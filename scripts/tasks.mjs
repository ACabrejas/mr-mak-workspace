#!/usr/bin/env node
// Workspace tasks from a terminal or an agent: node scripts/tasks.mjs <command> [options]
// Works without the app open; the app picks up every change. Run with --help for the commands.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TaskStore, TASK_LEVELS, TASK_STATUSES, TASK_TYPES } from '../desktop/service/tasks.mjs';

const help = `Workspace tasks

  list      [--status open|todo|doing|done|dismissed|all] [--project <card id>|none] [--review] [--json]
  show      <id> [--json]
  add       --title <text> [fields] [--body <markdown> | --body-file <file>]
  add       --json <file|->              one object: fields, "source": {...} and "body"
  update    <id> [fields] [--body-file <file>] [--append <heading> (--text <markdown> | --text-file <file>)]
            [--follow-up <message id>] [--json <file|->]   ("fields", "body", "append": [{heading, text}])
  find      [--message-id <id>] [--from <sender>] [--subject <text>] [--reference <code>]... [--text <words>] [--json]
  projects  [--json]                     Workspace cards, with their area and match hints
  settings  [--json]                     areas, categories, people and the default assignee

Fields: --title --status (${TASK_STATUSES.join('|')}) --project <card id> --area --assignee
  --categories a,b --urgency/--importance (${TASK_LEVELS.join('|')}) --due YYYY-MM-DD --review | --no-review
  --type (${TASK_TYPES.join('|')}) --links a,b
  Email source: --from --account --subject --received --message-id --link
  "none" clears a field. --repo <folder> chooses another Workspace.`;

const flags = new Set(['json', 'review', 'no-review', 'help']);
function parse(argv) {
  const options = { _: [], reference: [] };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (!arg.startsWith('--')) { options._.push(arg); continue; }
    const [name, inline] = arg.slice(2).split(/=(.*)/s);
    if (flags.has(name) && inline === undefined && !(name === 'json' && argv[index + 1] && !argv[index + 1].startsWith('--') && ['add', 'update'].includes(options._[0]))) { options[name] = true; continue; }
    const value = inline ?? argv[++index];
    if (value === undefined) throw usage(`--${name} needs a value.`);
    if (name === 'reference') options.reference.push(value); else options[name] = value;
  }
  return options;
}
const usage = message => Object.assign(new Error(message), { usage: true });
const none = value => value === 'none' ? null : value;
const stdin = async () => { const chunks = []; for await (const chunk of process.stdin) chunks.push(chunk); return Buffer.concat(chunks).toString('utf8'); };
const source = async file => file === '-' ? stdin() : readFile(path.resolve(file), 'utf8');
async function jsonInput(file) {
  try { return JSON.parse(await source(file)); } catch (error) { throw usage(`--json: ${error.message}`); }
}

function fieldsFrom(options) {
  const fields = {}, email = {};
  const map = { title: 'title', status: 'status', project: 'project', area: 'area', assignee: 'assignee', categories: 'categories', urgency: 'urgency', importance: 'importance', due: 'due', type: 'type', links: 'links' };
  for (const [flag, key] of Object.entries(map)) if (options[flag] !== undefined) fields[key] = none(options[flag]);
  if (options.review) fields.needsReview = true;
  if (options['no-review']) fields.needsReview = false;
  const sourceMap = { from: 'from', account: 'account', subject: 'subject', received: 'received', 'message-id': 'messageId', link: 'link' };
  for (const [flag, key] of Object.entries(sourceMap)) if (options[flag] !== undefined) email[key] = none(options[flag]);
  if (Object.keys(email).length) fields.source = email;
  return fields;
}
// Flags win over the JSON input; the email source is merged key by key.
const merge = (given, flagged) => ({ ...given, ...flagged, ...(given.source && flagged.source ? { source: { ...given.source, ...flagged.source } } : {}) });
const bodyFrom = async options => options['body-file'] ? source(options['body-file']) : options.body;
const line = task => `${task.id}  [${task.status}]${task.due ? ` due ${task.due}` : ''}${task.needsReview ? ' (needs review)' : ''}  ${task.title}${task.project ? `  · ${task.project}` : ''}${task.error ? `  ! ${task.error}` : ''}`;
const print = value => process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`);

async function main(argv) {
  const options = parse(argv);
  const [command, id] = options._;
  if (!command || options.help) { print(help); return; }
  const repo = path.resolve(options.repo || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const store = new TaskStore(repo);
  switch (command) {
    case 'list': {
      let tasks = await store.list({ status: options.status || 'open', project: options.project });
      if (options.review) tasks = tasks.filter(task => task.needsReview);
      if (options.json) return print(tasks.map(({ path: _path, revision: _revision, ...task }) => task));
      return print(tasks.length ? tasks.map(line).join('\n') : 'No tasks match.');
    }
    case 'show': {
      if (!id) throw usage('show needs a task id.');
      const task = await store.read(id);
      if (options.json) return print(task);
      return print(await readFile(task.path, 'utf8'));
    }
    case 'add': {
      const given = typeof options.json === 'string' ? await jsonInput(options.json) : {};
      const { body = await bodyFrom(options), ...fields } = merge(given, fieldsFrom(options));
      const task = await store.create(fields, body || '');
      return print(options.json ? task : `Created ${task.id}\n${task.path}`);
    }
    case 'update': {
      if (!id) throw usage('update needs a task id.');
      const given = typeof options.json === 'string' ? await jsonInput(options.json) : {};
      const fields = merge(given.fields || {}, fieldsFrom(options));
      const append = [].concat(given.append || []);
      if (options.append) append.push({ heading: options.append, text: options['text-file'] ? await source(options['text-file']) : options.text });
      if (options['follow-up']) {
        const current = await store.show(id);
        const known = current.source?.followUps || [];
        if (current.source?.messageId !== options['follow-up'] && !known.includes(options['follow-up'])) fields.source = { ...(fields.source || {}), followUps: [...known, options['follow-up']] };
      }
      const body = given.body ?? (options['body-file'] ? await source(options['body-file']) : undefined);
      const task = await store.update(id, { fields, body, append });
      return print(options.json ? task : `Updated ${task.id}`);
    }
    case 'find': {
      const query = { messageId: options['message-id'], from: options.from, subject: options.subject, references: options.reference, text: options.text, limit: options.limit };
      if (!Object.values(query).some(value => Array.isArray(value) ? value.length : value)) throw usage('find needs --message-id, --from, --subject, --reference or --text.');
      const matches = await store.find(query);
      if (options.json) return print(matches);
      return print(matches.length ? matches.map(match => `${match.id}  [${match.status}]  ${match.title}  — ${match.reasons.join(', ')} (${match.score})`).join('\n') : 'No similar task.');
    }
    case 'projects': {
      const projects = (await store.projects()).filter(project => project.status !== 'archived');
      if (options.json) return print(projects);
      return print(projects.map(project => `${project.id}  ${project.title}${project.area ? `  · ${project.area}` : ''}${project.matchHints.length ? `  · hints: ${project.matchHints.join(', ')}` : ''}`).join('\n') || 'No Workspace cards.');
    }
    case 'settings': return print(await store.settings());
    default: throw usage(`Unknown command "${command}".`);
  }
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(`${error.message}\n${error.usage ? '\nRun with --help for the commands.\n' : ''}`);
  process.exitCode = error.usage ? 2 : 1;
});
