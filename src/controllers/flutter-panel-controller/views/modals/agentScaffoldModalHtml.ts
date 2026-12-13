/**
 * Air Flutter - panel modal markup
 * The AI agent architect modal, assembled from its shell and five step sections.
 *
 * The markup lives one fragment per step under ./agentScaffold/. This function concatenates them in
 * order; the pin in test/test-agent-scaffold-modal-html.js compares the result byte for byte with
 * the template as it was before the split.
 */
import { AGENT_SCAFFOLD_SHELL_HEAD } from './agentScaffold/shell';
import {
  AGENT_SCAFFOLD_STEP_ONE,
  AGENT_SCAFFOLD_STEP_TWO,
  AGENT_SCAFFOLD_STEP_THREE,
  AGENT_SCAFFOLD_STEP_FOUR,
  AGENT_SCAFFOLD_STEP_FIVE
} from './agentScaffold/steps';

export function getAgentScaffoldModalHtml(): string {
  return (
    AGENT_SCAFFOLD_SHELL_HEAD +
    AGENT_SCAFFOLD_STEP_ONE +
    AGENT_SCAFFOLD_STEP_TWO +
    AGENT_SCAFFOLD_STEP_THREE +
    AGENT_SCAFFOLD_STEP_FOUR +
    AGENT_SCAFFOLD_STEP_FIVE
  );
}
