#!/usr/bin/env python3
"""
MCOF Intelligent Telemetry — Scikit-learn IsolationForest Anomaly Detector.
Reads a JSON payload from stdin with `clouds` and `vnfs` metric arrays,
trains/fits an IsolationForest baseline on normal operating envelopes,
and returns anomaly predictions, scores, and diagnostic reasons.
"""
import json
import sys
import numpy as np
from sklearn.ensemble import IsolationForest


def build_cloud_model():
    rng = np.random.RandomState(42)
    # Normal operating envelope: [cpu, memory, latency, pkt_loss]
    normal = np.column_stack([
        rng.normal(45, 14, 240).clip(5, 78),
        rng.normal(50, 12, 240).clip(10, 78),
        rng.normal(14, 7, 240).clip(1, 35),
        rng.exponential(0.05, 240).clip(0.0, 0.4),
    ])
    model = IsolationForest(contamination=0.06, random_state=42, n_estimators=80)
    model.fit(normal)
    return model


def build_vnf_model():
    rng = np.random.RandomState(7)
    # Normal VNF envelope: [cpu, memory, throughput_gbps, pkt_loss]
    normal = np.column_stack([
        rng.normal(32, 14, 240).clip(2, 75),
        rng.normal(40, 14, 240).clip(5, 75),
        rng.normal(6.0, 3.0, 240).clip(0.5, 18.0),
        rng.exponential(0.04, 240).clip(0.0, 0.3),
    ])
    model = IsolationForest(contamination=0.06, random_state=7, n_estimators=80)
    model.fit(normal)
    return model


def diagnose_cloud(c, pred, score):
    reasons = []
    if c.get("cpu", 0) >= 82:
        reasons.append(f"High CPU utilization ({c['cpu']}%)")
    if c.get("memory", 0) >= 82:
        reasons.append(f"High Memory utilization ({c['memory']}%)")
    if c.get("latency", 0) >= 45:
        reasons.append(f"Elevated network latency ({c['latency']} ms)")
    if c.get("pkt_loss", 0) >= 0.8:
        reasons.append(f"Packet loss degradation ({c['pkt_loss']}%)")
    is_anomaly = bool(pred == -1 or len(reasons) > 0)
    if is_anomaly and not reasons:
        reasons.append("Multivariate telemetry deviation detected by IsolationForest")
    severity = "critical" if (c.get("cpu", 0) >= 90 or c.get("latency", 0) >= 75 or c.get("pkt_loss", 0) >= 1.5) else "warning"
    return {
        "id": c.get("id"),
        "name": c.get("name", c.get("id")),
        "anomaly": is_anomaly,
        "score": round(float(-score), 4),
        "severity": severity if is_anomaly else "normal",
        "reasons": reasons,
    }


def diagnose_vnf(v, pred, score):
    reasons = []
    if v.get("cpu", 0) >= 80:
        reasons.append(f"VNF CPU saturation ({v['cpu']}%)")
    if v.get("memory", 0) >= 80:
        reasons.append(f"VNF Memory pressure ({v['memory']}%)")
    if v.get("pkt_loss", 0) >= 0.8:
        reasons.append(f"VNF packet loss ({v['pkt_loss']}%)")
    if v.get("status") in ("error", "unhealthy", "warning"):
        reasons.append(f"VNF health state: {v.get('status')}")
    is_anomaly = bool(pred == -1 or len(reasons) > 0)
    if is_anomaly and not reasons:
        reasons.append("Multivariate VNF behavior anomaly detected by IsolationForest")
    severity = "critical" if (v.get("cpu", 0) >= 90 or v.get("status") in ("error", "unhealthy")) else "warning"
    return {
        "id": v.get("id"),
        "name": v.get("name", v.get("id")),
        "anomaly": is_anomaly,
        "score": round(float(-score), 4),
        "severity": severity if is_anomaly else "normal",
        "reasons": reasons,
    }


def main():
    raw = sys.stdin.read()
    payload = json.loads(raw) if raw.strip() else {}
    clouds = payload.get("clouds", [])
    vnfs = payload.get("vnfs", [])

    cloud_model = build_cloud_model()
    vnf_model = build_vnf_model()

    cloud_results = []
    if clouds:
        X_c = np.array([
            [float(c.get("cpu", 0)), float(c.get("memory", 0)), float(c.get("latency", 0)), float(c.get("pkt_loss", 0))]
            for c in clouds
        ])
        preds = cloud_model.predict(X_c)
        scores = cloud_model.decision_function(X_c)
        for c, p, s in zip(clouds, preds, scores):
            cloud_results.append(diagnose_cloud(c, p, s))

    vnf_results = []
    if vnfs:
        X_v = np.array([
            [float(v.get("cpu", 0)), float(v.get("memory", 0)), float(v.get("throughput", 0)), float(v.get("pkt_loss", 0))]
            for v in vnfs
        ])
        preds = vnf_model.predict(X_v)
        scores = vnf_model.decision_function(X_v)
        for v, p, s in zip(vnfs, preds, scores):
            vnf_results.append(diagnose_vnf(v, p, s))

    print(json.dumps({
        "engine": "scikit-learn-IsolationForest",
        "clouds": cloud_results,
        "vnfs": vnf_results,
    }))


if __name__ == "__main__":
    main()
