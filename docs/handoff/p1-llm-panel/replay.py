"""Rebuild LLM/LLM agreement, LLM/rule comparisons and row-level review files from submitted forms."""
import csv
import hashlib
import json
import runpy
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
panel = runpy.run_path(str(REPO / 'eval/style-panel.py'))
legacy = panel['LEGACY']


def write_csv(name, fields, rows):
    with (HERE / name).open('w', newline='', encoding='utf-8-sig') as out:
        writer = csv.DictWriter(out, fields)
        writer.writeheader()
        writer.writerows(rows)


def write_json(name, data):
    (HERE / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def read_grades(file, rows):
    return panel['load_form'](file, {(row[1], row[2], row[3]): row for row in rows})


def rule_audit(rows):
    by_judge = {name: read_grades(HERE / name / 'p1.csv', rows) for name in ('judge-a', 'judge-b')}
    comparisons = []
    for (task, item), (_, rule) in legacy['items']():
        if task not in ('C', 'A'):
            continue
        key = ('original', task, item)
        a, evidence_a = by_judge['judge-a'][key]
        b, evidence_b = by_judge['judge-b'][key]
        comparisons.append(dict(task=task, item=item, rule=rule, judge_a=a, judge_b=b,
                                evidence_a=evidence_a, evidence_b=evidence_b))

    metrics = {}
    for field in ('judge_a', 'judge_b'):
        pairs = [(r['rule'], r[field]) for r in comparisons if r['task'] == 'C']
        groups = {
            'C-applicability': [(x == 'n/a', y == 'n/a') for x, y in pairs],
            'C': [(x, y) for x, y in pairs if 'n/a' not in (x, y)],
            'A': [(r['rule'], r[field]) for r in comparisons if r['task'] == 'A'],
        }
        metrics[field] = {}
        for task, group in groups.items():
            ordinal = task in ('C', 'A')
            m = legacy['agreement'](group, ordinal)
            metrics[field][task] = dict(**m, raw_agreement=m['exact']/m['n'] if m['n'] else None,
                                       method='linear_weighted' if ordinal else 'nominal')
    write_csv('rule-comparison.csv', list(comparisons[0]), comparisons)
    write_json('rule-agreement.json', metrics)


def compare_d3_project(rows):
    cases = {r['case_id']: r for r in panel['historical_cases']()}
    columns = {'style_from': 'style_from_norm', 'style_to': 'style_to_norm',
               'outcome': 'outcome', 'label_confidence': 'label_confidence'}
    first = read_grades(HERE / 'judge-a/d3.csv', rows)
    second = read_grades(HERE / 'judge-b/d3.csv', rows)
    comparison = []
    for key, (a, _) in first.items():
        _, task, item = key
        b = second[key][0]
        project = cases[item][columns[task]]
        if a != b:
            status = 'judges_split'
        elif a == project:
            status = 'all_agree'
        else:
            status = 'shared_departure'
        comparison.append(dict(item=item, task=task, project=project, judge_a=a, judge_b=b, comparison=status))
    write_csv('d3-project-comparison.csv', list(comparison[0]), comparison)


def main():
    panel['check_revision']()
    for line in (HERE / 'sha256.txt').read_text(encoding='utf-8').splitlines():
        expected, name = line.split(maxsplit=1)
        if hashlib.sha256((HERE / name).read_bytes()).hexdigest() != expected:
            raise ValueError(f'Panel input or submission digest mismatch: {name}')
    p1 = panel['panel']()
    all_disagreements = []
    for form, rows in [('p1', p1), ('d3', panel['d3_panel']())]:
        report = panel['compare'](HERE / 'judge-a' / (form + '.csv'), HERE / 'judge-b' / (form + '.csv'), rows)
        report['reviewer_type'] = 'LLM-LLM'
        if form == 'd3':
            report['population'] = 'all_19_candidates'
            report['case_ids_scored'] = sorted({r[3] for r in rows})
            compare_d3_project(rows)
        write_json(form + '-agreement.json', report)
        for difference in report['disagreements']:
            all_disagreements.append(dict(form=form, **difference))
    fields = ['form', 'cohort', 'task', 'item', 'a', 'b', 'evidence_a', 'evidence_b']
    write_csv('disagreements.csv', fields, all_disagreements)
    rule_audit(p1)


if __name__ == '__main__':
    main()
