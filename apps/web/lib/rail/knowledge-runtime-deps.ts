import "server-only";

import { retrieveRailKnowledge } from "./knowledge-retrieval";
import { planRailRetrieval } from "./planner";
import { runRailTool } from "./tools";

export const railKnowledgeRuntimeDeps = {
  plan: planRailRetrieval,
  retrieve: retrieveRailKnowledge,
  runTool: runRailTool,
};
