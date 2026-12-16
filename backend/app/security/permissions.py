from __future__ import annotations

from enum import Enum
from pydantic import BaseModel


class PermissionLevel(str, Enum):
    READ_ONLY = "read_only"
    WORKSPACE_WRITE = "workspace_write"
    AUTOMATION_RESTRICTED = "automation_restricted"
    ELEVATED_DESTRUCTIVE = "elevated_destructive"


class PermissionDecision(BaseModel):
    allowed: bool
    reason: str | None = None


def evaluate_tool_permission(
    tool_name: str,
    permission: PermissionLevel,
    automation_kill_switch: bool = True,
    explicit_approval: bool = False,
) -> PermissionDecision:
    if permission == PermissionLevel.AUTOMATION_RESTRICTED and automation_kill_switch:
        return PermissionDecision(
            allowed=False,
            reason=(
                f'Tool "{tool_name}" is blocked because the Automation Kill Switch is enabled.'
            ),
        )

    if permission == PermissionLevel.ELEVATED_DESTRUCTIVE and not explicit_approval:
        return PermissionDecision(
            allowed=False,
            reason=f'Tool "{tool_name}" requires explicit human approval.',
        )

    return PermissionDecision(allowed=True)
