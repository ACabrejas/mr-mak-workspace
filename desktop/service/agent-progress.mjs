// Providers expose tool names at different points in a turn. Classify those
// names without reading prompts, tool arguments or results.
export function toolProgress(name) {
  const tool = String(name || '').split(/__|\./).pop().toLowerCase();
  if (/^(web_search(_call|_preview)?|google_search|search(_web|_files|_code|_text)?|grep(_search)?|glob|find_files|file_search)$/.test(tool)) return 'Searching';
  if (/^(read(_file|_resource|_notebook)?|view_file|list_(dir|directory|files|resources)|get_file)$/.test(tool)) return 'Reading';
  if (/^(apply_patch|edit(_file)?|write(_file|_to_file)?|replace(_file_content)?|multi_edit|notebookedit)$/.test(tool)) return 'Editing';
  if (/^(exec(_command)?|command_execution|shell(_command)?|bash|powershell|run_(command|shell_command)|terminal)$/.test(tool)) return 'Running command';
  if (/^(webfetch|web_fetch|fetch(_url)?|browse(_url)?|open_url)$/.test(tool)) return 'Browsing';
  if (/^(update_plan|plan|todowrite|todo_write)$/.test(tool)) return 'Planning';
  if (/^(wait|wait_agent|wait_for_agent|wait_for_agents)$/.test(tool)) return 'Waiting for agents';
  if (/^(spawn_agent|send_input|send_message_to_thread)$/.test(tool)) return 'Delegating';
  return 'Using tool';
}
