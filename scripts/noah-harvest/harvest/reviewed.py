"""Static review of operator-supplied artifacts, with a Noah discovery hand-off."""

from __future__ import annotations

import base64
import hashlib
import ipaddress
import json
import os
import re
import stat
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

from .gate import run_gate
from .models import AgentCandidate, AgentFile, Verdict

MAX_FILE = 1024 * 1024
MAX_TOTAL = 16 * MAX_FILE
MAX_FILES = 512
MAX_CANDIDATES = 100
DIGEST = re.compile(r"[a-f0-9]{64}")
DIRECTORY = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}")
HOST = re.compile(r"[a-z0-9-]+(?:\.[a-z0-9-]+)+")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def bounded_text(value, maximum):
    require(isinstance(value, str) and bool(value.strip()) and len(value) <= maximum
            and not any(ord(char) < 32 or ord(char) == 127 for char in value), "invalid text field")
    return value.strip()


def url(value, onion=False):
    value = bounded_text(value, 480)
    parsed = urlsplit(value)
    host = parsed.hostname or ""
    require(parsed.username is None and parsed.password is None and not parsed.query
            and not parsed.fragment and parsed.port is None
            and parsed.netloc.lower() == host and "\\" not in value and not any(c.isspace() for c in value),
            "source URL must be a canonical address without parameters")
    if onion:
        require(parsed.scheme in {"http", "https"}
                and re.fullmatch(r"[a-z2-7]{56}\.onion", host), "a Tor v3 source URL is required")
        raw = base64.b32decode(host[:-6].upper())
        checksum = hashlib.sha3_256(b".onion checksum" + raw[:32] + raw[-1:]).digest()[:2]
        require(raw[-1] == 3 and raw[32:34] == checksum, "invalid Tor v3 address")
        return value
    require(parsed.scheme == "https" and HOST.fullmatch(host)
            and not host.endswith((".onion", ".local", ".lan", ".internal", ".localhost", ".test", ".invalid")),
            "the public evidence and project require an HTTPS URL")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        require(not all(x.isdigit() for x in host.split(".")), "numeric hostname")
        return value
    raise ValueError("IP address is not a publisher URL")


def timestamp(value, now):
    text = bounded_text(value, 36)
    require(text.endswith("Z"), "timestamp must be UTC")
    parsed = datetime.fromisoformat(text[:-1] + "+00:00")
    require(parsed <= now, "timestamp is in the future")
    return parsed


def document(path, schema, entries_key):
    with Path(path).open("rb") as file:
        raw = file.read(MAX_FILE + 1)
    require(len(raw) <= MAX_FILE, "manifest too large")
    obj = json.loads(raw)
    require(isinstance(obj, dict) and obj.get("schema") == schema
            and isinstance(obj.get(entries_key), list) and len(obj[entries_key]) <= MAX_CANDIDATES
            and all(isinstance(row, dict) for row in obj[entries_key]), f"invalid {schema}")
    return obj[entries_key]


def inspect_files(directory):
    """Capture the exact bytes scanned by the gate before producing a review ID."""
    require(directory.is_dir() and not directory.is_symlink(), "candidate folder missing or linked")
    files, hashes, total, unread = [], [], 0, False
    def walk_error(error):
        raise error

    for parent, folders, names in os.walk(directory, onerror=walk_error, followlinks=False):
        folders.sort()
        for name in folders:
            require(not (Path(parent) / name).is_symlink(), "linked directory in candidate")
        if ".git" in folders:
            folders.remove(".git")
        for name in sorted(names):
            path = Path(parent) / name
            info = path.lstat()
            require(stat.S_ISREG(info.st_mode), "non-regular file in candidate")
            require(len(files) < MAX_FILES and info.st_size <= MAX_FILE
                    and total + info.st_size <= MAX_TOTAL, "candidate exceeds inspection budget")
            with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as handle:
                require(stat.S_ISREG(os.fstat(handle.fileno()).st_mode), "non-regular file in candidate")
                data = handle.read(min(MAX_FILE, MAX_TOTAL - total) + 1)
            require(len(data) <= MAX_FILE and total + len(data) <= MAX_TOTAL, "candidate exceeds inspection budget")
            total += len(data)
            relative = path.relative_to(directory).as_posix()
            hashes.append([relative, hashlib.sha256(data).hexdigest()])
            try:
                text = data.decode("utf-8") if b"\0" not in data else None
            except UnicodeDecodeError:
                text = None
            unread |= text is None
            files.append(AgentFile(relative, len(data), text))
    return files, sorted(hashes), unread


def inspect_candidate(row, root, now):
    folder = row.get("folder")
    require(isinstance(folder, str) and DIRECTORY.fullmatch(folder), "invalid candidate folder")
    origin = row.get("origin")
    require(isinstance(origin, dict) and origin.get("kind") in ("public", "community", "onion"), "invalid source kind")
    provenance = {"kind": origin["kind"], "url": url(origin.get("url"), onion=origin["kind"] == "onion")}
    project = url(row.get("project"))
    evidence = url(row.get("evidence"))
    revision = row.get("sourceRevision")
    if revision is not None:
        require(isinstance(revision, str) and re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", revision),
                "source revision must be a Git commit or artifact SHA-256")
    observed = timestamp(row.get("observedAt"), now)
    require(observed > now - timedelta(days=30), "source observation has expired")
    name, maker = bounded_text(row.get("name"), 100), bounded_text(row.get("maker"), 100)
    license_id = bounded_text(row.get("license"), 64)
    summary = bounded_text(row.get("summaryJa"), 380)
    require(re.search(r"[ぁ-ヿ㐀-鿿]", summary), "a Japanese summary is required")
    files, hashes, unread = inspect_files(root / folder)
    require(any(re.fullmatch(r"(?:LICENSE|COPYING)(?:\.[a-zA-Z0-9]+)?", file.relpath, re.I)
                and file.text and file.text.strip() for file in files), "publisher license text missing")
    candidate = AgentCandidate(
        source_kind="reviewed-drop", source_ref=project,
        files=files, metadata={"license": license_id, "title": name, "description": summary},
    )
    gate = run_gate(candidate)
    verdict = gate.verdict
    if unread and verdict is Verdict.ACCEPT:
        verdict = Verdict.REVIEW
    reviewed = {
        "project": project, "evidence": evidence, "origin": provenance, "observedAt": row["observedAt"],
        "name": name, "maker": maker, "license": license_id, "summaryJa": summary, "files": hashes,
        "sourceRevision": revision,
    }
    digest = hashlib.sha256(json.dumps(reviewed, sort_keys=True, ensure_ascii=True,
                                      separators=(",", ":")).encode()).hexdigest()
    return reviewed, {
        "folder": folder, "reviewDigest": digest, "verdict": verdict.value,
        "origin": provenance, "project": project, "evidence": evidence, "sourceRevision": revision,
        "fileCount": len(files), "unreadFile": unread,
        "findings": sorted({f"{finding.severity.value}:{finding.check}" for finding in gate.findings}),
    }


def review_drops(manifest, root, approvals=None, now=None):
    """Inspect a withdrawn/changed snapshot again on every export."""
    now = now or datetime.now(timezone.utc)
    rows = document(manifest, "noah-harvest-drops/1", "candidates")
    reviewed = {}
    if approvals:
        for approval in document(approvals, "noah-harvest-approvals/1", "approvals"):
            digest = approval.get("reviewDigest")
            require(isinstance(digest, str) and DIGEST.fullmatch(digest)
                    and digest not in reviewed and approval.get("decision") in ("approve", "withdraw"),
                    "invalid or duplicate approval")
            checked = timestamp(approval.get("reviewedAt"), now)
            reviewer = bounded_text(approval.get("reviewer"), 120)
            require(approval.get("rightsConfirmed") is True or approval["decision"] == "withdraw",
                    "approval requires confirmed rights")
            reviewed[digest] = (approval["decision"], checked, reviewer)
    root = Path(root).resolve(strict=True)
    require(root.is_dir(), "candidate root must be a folder")
    leads, results, projects = [], [], set()
    for row in rows:
        try:
            candidate, result = inspect_candidate(row, root, now)
            project = candidate["project"].rstrip("/")
            require(project not in projects, "duplicate project URL")
            projects.add(project)
            decision, at, reviewer = reviewed.get(result["reviewDigest"], (None, None, None))
            result["approved"] = (
                result["verdict"] == "accept" and decision == "approve"
                and at >= timestamp(candidate["observedAt"], now)
            )
            if result["approved"]:
                leads.append({
                    "project": candidate["project"], "foundAt": candidate["observedAt"],
                    "readBy": f"Harvest Gate · {reviewer}",
                    "understanding": {
                        "name": candidate["name"], "maker": candidate["maker"],
                        "summary": f"{candidate['summaryJa']} 利用条件: {candidate['license']}。Harvest Gateで静的検査済み。",
                        "page": candidate["evidence"],
                    },
                })
        except (ValueError, OSError) as exc:
            result = {"verdict": "review", "approved": False,
                      "error": str(exc) if isinstance(exc, ValueError) else "candidate input unavailable"}
        results.append(result)
    return {"schema": "noah-harvest-drop-review/1", "results": results}, {
        "schema": "noah-scout-leads/1", "leads": leads,
    }
