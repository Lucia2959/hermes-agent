"""Regression tests for #60132: safe Windows native ``--version`` capture.

Corporate-managed Windows PowerShell hosts can fail native command captures such
as ``$version = & $managedUv --version`` before the installer can inspect the
process result.  The installer should use ``Start-Process`` with redirected temp
files for simple native version probes so stdout/stderr decoding and
``$ErrorActionPreference`` do not turn a successful dependency probe into a hard
failure.
"""

from __future__ import annotations

from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
INSTALL_PS1 = REPO_ROOT / "scripts" / "install.ps1"


def _install_ps1() -> str:
    return INSTALL_PS1.read_text(encoding="utf-8")


def _function_block(source: str, name: str) -> str:
    start = source.index(f"function {name}")
    try:
        end = source.index("\nfunction ", start + 1)
    except ValueError:
        end = len(source)
    return source[start:end]


def test_native_capture_helper_uses_start_process_redirection() -> None:
    text = _install_ps1()
    helper = _function_block(text, "Invoke-NativeCaptureSafe")

    assert "Start-Process -FilePath $FilePath" in helper
    assert "-RedirectStandardOutput $stdoutFile" in helper
    assert "-RedirectStandardError $stderrFile" in helper
    assert "$global:LASTEXITCODE = $proc.ExitCode" in helper
    assert "Remove-Item $stdoutFile, $stderrFile -Force" in helper


def test_install_uv_versions_are_captured_without_call_operator_assignment() -> None:
    text = _install_ps1()
    install_uv = _function_block(text, "Install-Uv")

    assert "& $managedUv --version" not in install_uv
    assert install_uv.count(
        'Invoke-NativeCaptureSafe -FilePath $managedUv -ArgumentList @("--version")'
    ) == 2
    assert "Managed uv exists but failed to run --version" in install_uv
    assert "uv installed at $managedUv but --version failed" in install_uv


def test_native_version_probe_sites_use_capture_helper() -> None:
    text = _install_ps1()

    forbidden_fragments = [
        "$version = & $managedUv --version",
        "$version = git --version",
        "$version = & $gitExe --version",
        "$ver = & $pythonPath --version",
        "$sysVer = & python --version",
        "$version = node --version",
        "& $managedNode --version",
        '& "$HermesHome\\node\\node.exe" --version',
        "rg --version | Select-Object",
    ]
    for fragment in forbidden_fragments:
        assert fragment not in text

    expected_helper_sites = [
        "$managedUv",
        "$pythonPath",
        "$pythonSource",
        "$gitCmd.Source",
        "$gitExe",
        "$nodeCmd.Source",
        "$managedNode",
        '"$HermesHome\\node\\node.exe"',
        "$rgCmd.Source",
    ]
    for site in expected_helper_sites:
        assert f"Invoke-NativeCaptureSafe -FilePath {site}" in text
