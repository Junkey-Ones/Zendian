import type { ProjectConsoleData } from "../homepage/types";
import type { Task } from "./TaskSyncService";
import { planWeek } from "./assistant-brief";
import { planningDeadline } from "./task-flow";

/** A read-only projection. File timestamps are never business events. */
export function projectSnapshot(data: ProjectConsoleData, tasks: readonly Task[], today: string) {
  const plan = planWeek(tasks,today);
  const stage = data.researchStages?.find(s => s.state === "current");
  const milestone = data.timeline?.milestones?.filter(m => !m.completed && m.date)
    .sort((a,b) => a.date.localeCompare(b.date))[0];
  const questions = data.researchQuestions?.filter(q => q.status === "open" || q.status === "verifying") ?? [];
  const lastDone = tasks.filter(t => t.completed && t.completedAt && Number.isFinite(Date.parse(t.completedAt)))
    .sort((a,b) => Date.parse(b.completedAt!) - Date.parse(a.completedAt!))[0];
  const risks = tasks.filter(t => !t.completed && (t.blockedBy?.length || t.state === "question" ||
    t.state === "waiting" || (t.due && t.due < today) || plan.risks.includes(t)))
    .sort((a,b) => (planningDeadline(a).day || "9999").localeCompare(planningDeadline(b).day || "9999"));
  return {projectId:data.projectId, stage, milestone, questions, lastDone, risks, actions:plan.suggestions};
}
