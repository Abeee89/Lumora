import type { Todo, TodoPriority } from "@/modules/tasks/public";

/**
 * FR-023: open to-dos due today and overdue share one card, in the FR-095 order. The two
 * filters arrive as separate reads (or as two API pages on a refresh), so the merge keeps
 * one row per id and re-applies the FR-095 composite.
 *
 * The composite lives in the Tasks module (`sortKey`), which is server code: a `"use
 * client"` file may not import it without pulling `pg` into the browser bundle. The key is
 * mirrored here instead and `tests/unit/dashboard-merge.test.ts` pins the two together, so
 * a change to BR-031 or FR-095 fails that test rather than drifting quietly.
 */

/** BR-031: the rank the FR-095 order sorts on; high=0, medium=1, low=2. Mirrors the module. */
function priorityRank(priority: TodoPriority): number {
  return priority === "high" ? 0 : priority === "medium" ? 1 : 2;
}

/** FR-095: rank, then due date ascending with null last, then creation time, then id. */
export function todoOrderKey(todo: Todo): string {
  return [
    priorityRank(todo.priority),
    todo.dueDate === null ? "" : todo.dueDate,
    todo.createdAt,
    todo.id,
  ].join("|");
}

export function mergeDueTodos(groups: readonly (readonly Todo[])[], limit: number): Todo[] {
  const byId = new Map<string, Todo>();
  for (const group of groups) {
    for (const todo of group) {
      if (!todo.done) byId.set(todo.id, todo);
    }
  }
  return [...byId.values()]
    .sort((left, right) => {
      const leftKey = todoOrderKey(left);
      const rightKey = todoOrderKey(right);
      return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
    })
    .slice(0, limit);
}
