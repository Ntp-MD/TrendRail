import "server-only";

import { retrieveRailKnowledge } from "./knowledge-retrieval";
import { readRailMemory, writeRailMemory } from "./memory";
import { planRailRetrieval } from "./planner";
import { runRailTool } from "./tools";

export const railKnowledgeRuntimeDeps = {
  plan: planRailRetrieval,
  retrieve: retrieveRailKnowledge,
  runTool: runRailTool,
  readMemory: readRailMemory,
  writeMemory: writeRailMemory,
};
