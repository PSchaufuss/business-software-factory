"""Prepare and record a manual, read-only security review."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
REVIEW_DIR = ROOT / ".local" / "security-reviews"
MAX_PATCH = 30_000
FINDING_KEYS = {"severity", "location", "evidence", "recommendation"}
RECOMMENDED_REVIEW_MODEL = "gpt-6.2-astra"
RECOMMENDED_REVIEW_EFFORT = "low"


def git(*args):
    return subprocess.check_output(
        ["git", *args], cwd=ROOT, encoding="utf-8", errors="replace", timeout=15
    )


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def read_review_file(path):
    resolved = path.resolve()
    if not resolved.is_relative_to(ROOT):
        raise ValueError("Keep feedback and responses inside the repository.")
    return resolved.read_text(encoding="utf-8-sig")


def prepare(folder, base, feedback_file):
    prompt = (HERE / "agents/security.md").read_text(encoding="utf-8")
    if base is None:
        source = "Synthetic inquiry export example"
        patch = (HERE / "examples/security-review.diff").read_text(encoding="utf-8")
    else:
        base_commit = git("rev-parse", "--verify", "--end-of-options", base + "^{commit}").strip()
        head = git("rev-parse", "HEAD").strip()
        source = f"Committed diff {base_commit}..{head}"
        patch = git("diff", "--no-ext-diff", "--no-textconv", base_commit, head, "--")
    if not patch.strip() or len(patch) > MAX_PATCH:
        raise ValueError(f"Supply a nonempty diff of at most {MAX_PATCH:,} characters.")

    feedback = read_review_file(feedback_file) if feedback_file else ""
    if len(feedback) > 4000:
        raise ValueError("Owner feedback must be at most 4,000 characters.")
    folder.mkdir(parents=True, exist_ok=False)
    packet = {
        "role": "Security review",
        "recommended_model": RECOMMENDED_REVIEW_MODEL,
        "recommended_reasoning_effort": RECOMMENDED_REVIEW_EFFORT,
        "source": source,
        "prompt_sha256": digest(prompt),
        "change_sha256": digest(patch),
        "owner_feedback": feedback,
    }
    (folder / "review.json").write_text(json.dumps(packet, indent=2), encoding="utf-8")
    instructions = prompt + "\n\nReview packet (JSON)\n\n" + json.dumps(
        {**packet, "untrusted_diff": patch}, ensure_ascii=False, indent=2
    )
    (folder / "prompt.txt").write_text(instructions, encoding="utf-8")
    return folder / "prompt.txt"


def is_text(value):
    return isinstance(value, str) and bool(value.strip())


def record(folder, response_file, model=None, effort=None):
    packet = json.loads((folder / "review.json").read_text(encoding="utf-8"))
    raw = read_review_file(response_file)
    if len(raw) > 25_000:
        raise ValueError("Review response exceeds 25,000 characters.")
    result = json.loads(raw)
    if (not isinstance(result, dict) or result.keys() != {"summary", "findings", "limitations"}
            or not is_text(result["summary"]) or not isinstance(result["findings"], list)
            or not isinstance(result["limitations"], list)
            or not all(is_text(item) for item in result["limitations"])):
        raise ValueError("Response must match the security review prompt's JSON format.")
    for finding in result["findings"]:
        if (not isinstance(finding, dict) or finding.keys() != FINDING_KEYS
                or not all(is_text(finding[key]) for key in FINDING_KEYS)
                or finding["severity"] not in ("high", "medium", "low")):
            raise ValueError("Each finding must have severity, location, evidence and recommendation.")

    # Render model and feedback text as plain code blocks, including any Markdown it contains.
    def literal(value):
        return "\n".join("    " + line for line in value.splitlines())

    report = [
        "# Security review", "", f"Source: {packet['source']}",
        f"Prompt SHA-256: `{packet['prompt_sha256']}`",
        f"Change SHA-256: `{packet['change_sha256']}`", "",
        "Advisory report for owner review.", "", "## Model selected by the owner", "",
        literal(model) if model else "Not recorded.", "",
        f"Reasoning effort: {effort or 'Not recorded.'}", "", "## Summary", "",
        literal(result["summary"]), "", "## Findings", "",
    ]
    if not result["findings"]:
        report.append("No findings reported for the supplied change.")
    for number, finding in enumerate(result["findings"], start=1):
        report.extend([
            f"### {number}. {finding['severity'].title()}", "",
            literal(f"Location: {finding['location']}\nEvidence: {finding['evidence']}\n"
                    f"Recommendation: {finding['recommendation']}"), "",
        ])
    report += ["", "## Limitations", ""]
    report += [literal(item) + "\n" for item in result["limitations"]] or ["None reported."]
    report += ["", "## Owner feedback supplied", "",
               literal(packet["owner_feedback"]) if packet["owner_feedback"] else "None."]
    path = folder / "report.md"
    with path.open("x", encoding="utf-8") as handle:
        handle.write("\n".join(report) + "\n")
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    prepare_cli = commands.add_parser("prepare")
    prepare_cli.add_argument("name")
    source = prepare_cli.add_mutually_exclusive_group(required=True)
    source.add_argument("--demo", action="store_true")
    source.add_argument("--base", help="Compare this revision with committed HEAD")
    prepare_cli.add_argument("--feedback", type=Path)
    record_cli = commands.add_parser("record")
    record_cli.add_argument("name")
    record_cli.add_argument("response", type=Path)
    record_cli.add_argument("--model", help="Model you selected when submitting the review prompt")
    record_cli.add_argument("--effort", choices=("low", "medium", "high", "xhigh", "max"),
                            help="Reasoning effort you selected when submitting the review prompt")
    args = parser.parse_args()
    if not args.name or not all(c.isascii() and (c.isalnum() or c in "-_") for c in args.name):
        parser.error("Use only ASCII letters, numbers, hyphens and underscores in the review name.")
    folder = REVIEW_DIR / args.name
    try:
        result = (prepare(folder, args.base, args.feedback) if args.action == "prepare"
                  else record(folder, args.response, args.model, args.effort))
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        parser.exit(1, f"Security review: {exc}\n")
    print(result)


if __name__ == "__main__":
    main()
