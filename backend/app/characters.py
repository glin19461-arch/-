import json
import re

from .errors import ValidationError

OPTIONS = {
    "expression": ("smile", "cheer", "shy"),
    "outfit": ("cape", "hoodie", "sailor"),
    "palette": ("violet", "mint", "peach", "midnight"),
    "charm": ("star", "moon", "flower"),
}
SCENES = ("cold", "fever", "stomach", "travel", "overslept")


# A–H are independent, sequential part families per MECHAIDOLL model.
PART_IDS = {
    model: {f"{prefix}{i:02d}" for prefix, count in zip("ABCDEFGH", counts)
            for i in range(1, count + 1)}
    for model, counts in {
        "V4-001": (18, 10, 4, 10, 13, 13, 14, 14),
        "V4-002": (20, 10, 28, 12, 14, 14, 14, 14),
        "V4-003": (27, 15, 41, 16, 18, 18, 17, 17),
        "V4-004": (30, 15, 38, 16, 19, 19, 17, 17),
    }.items()
}


def valid_mecha(value):
    if not isinstance(value, dict) or set(value) != {"model", "parts", "wings"}:
        return False
    if not isinstance(value["model"], str) or value["model"] not in PART_IDS:
        return False
    allowed = PART_IDS[value["model"]]
    if type(value["wings"]) is not int or not 0 <= value["wings"] <= 100:
        return False
    parts = value["parts"]
    return isinstance(parts, dict) and len(parts) <= len(allowed) and all(
        key in allowed and isinstance(pair, list) and len(pair) == 2
        and isinstance(pair[0], str) and re.fullmatch(r"#[a-fA-F0-9]{6}", pair[0])
        and pair[1] in ("factory", "matte", "gloss", "metal")
        for key, pair in parts.items()
    )


def encode_avatar(value):
    if valid_mecha(value):
        return json.dumps(value, separators=(",", ":"))
    if (not isinstance(value, dict) or set(value) != set(OPTIONS)
            or any(value[key] not in choices for key, choices in OPTIONS.items())):
        raise ValidationError({"avatar": "请从提供的选项中选择完整的角色外观。"})
    return json.dumps(value, separators=(",", ":"))


def decode_avatar(value):
    return json.loads(value) if value else None
