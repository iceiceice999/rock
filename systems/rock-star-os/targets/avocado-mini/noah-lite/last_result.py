"""The last request and its result. Only the result number survives a USB reconnect."""
import contextlib
import json
import os
from pathlib import Path
import re
import tempfile
import watch as steps

STATE = "last-result.json"
RESUME = re.compile(r"続き(?:から|を直|に足)")
IDS = {"agent": re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"),
       "code": re.compile(r"Eve-\d{8}-\d{6}-[a-f0-9]{6}\.html")}


class Refused(ValueError):
    """A fixed sentence that is safe to show and speak."""


def html(previous, edits):
    """The page to hand to the model. A recorded page is handed over exactly when the edit is counted."""
    if isinstance(previous, dict):
        return previous.get("content", "") if edits else ""
    return previous


def remember(folder, result):
    if folder is None:
        return  # A guest: nothing is kept for the next one.
    # No request text, design or HTML here: the number, its kind and the edit count.
    out = None
    try:
        with tempfile.NamedTemporaryFile("w", dir=folder, prefix=".last-", delete=False) as out:
            json.dump({key: result[key] for key in ("kind", "id", "edits")}, out)
            out.flush()
            os.fsync(out.fileno())
        os.replace(out.name, Path(folder) / STATE)
    except OSError as error:
        # The result itself is already saved. Only resuming after a reconnect is lost.
        print("Last result number not kept:", type(error).__name__, flush=True)
        if out:
            with contextlib.suppress(OSError):
                os.unlink(out.name)


def resume(request, previous, folder):
    """Continue an earlier result only when the owner says so (「続きから直して」).

    Asked for but not found is a refusal, so that no unrelated answer is made instead."""
    if previous or not RESUME.search(request):
        return previous
    if folder is None:
        raise Refused("前の成果が見つかりません。")
    try:
        saved = json.loads((Path(folder) / STATE).read_text())
        kind, name, edits = saved["kind"], saved["id"], saved["edits"]
        if not IDS[kind].fullmatch(name) or type(edits) is not int or edits < 0:
            raise ValueError("Last result")
        result = dict(kind=kind, id=name, edits=edits, request="")
        if kind == "code":
            result["content"] = (Path(folder) / name).read_text()
        return result
    except (OSError, ValueError, KeyError, TypeError):
        raise Refused("前の成果が見つかりません。") from None


def follow(request, previous, api_port, utterance, watch=None):
    """Ask continue.mjs whether this request edits the last result. A new Agent version is saved there."""
    if not isinstance(previous, dict):
        return {"task": "none", "edits": 0}
    last = {key: previous[key] for key in ("kind", "id", "edits", "request")}
    return refusal(steps.run(["node", "--experimental-strip-types", str(Path(__file__).with_name("continue.mjs"))],
                             dict(request=request, previous=last, port=api_port, utterance=utterance, confirm=True), watch))


def refusal(step):
    if step["task"] == "refused":
        raise Refused(step["message"])
    return step
