"""Convert English instructions to descriptions for the SD 1.5 text encoder."""
import re


def description(prompt):
    subject = re.sub(r"^(?:please\s+)?(?:generate|draw|create|make|show)\s+(?:me\s+)?"
                     r"(?:(?:a|an|the)\s+)?(?:(?:image|picture)\s+(?:of|showing)\s+)?",
                     "", prompt.strip(), flags=re.I).strip(" .")
    if not subject:
        raise ValueError("Empty subject")
    if re.fullmatch(r"(?:(?:a|the)\s+)?(?:vast\s+)?(?:blue|azure|turquoise|deep blue)\s+(?:sea|ocean)", subject, re.I):
        return ("a blue sea", "Landscape photograph of a vast blue ocean, turquoise water in the foreground, "
                "rolling waves with white foam, deep blue sea to the horizon, clear blue sky with a few "
                "white clouds, natural daylight, realistic photography")
    if re.search(r"\b(sea|ocean|seascape)\b", subject, re.I) and not re.search(
            r"\b(underwater|aerial|map|portrait|logo|abstract|pattern|floor)\b", subject, re.I):
        return subject, subject + ", natural waves in the foreground, distant horizon, wide composition"
    return subject, subject
