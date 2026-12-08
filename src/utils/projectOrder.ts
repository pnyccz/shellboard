import type { Project, ProjectGroup } from "../store/appStore";

/** Case-insensitive, numeric-aware ("proj2" < "proj10") name order. */
export function compareProjectNames(a: Project, b: Project): number {
  return a.name.localeCompare(b.name, undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

export function orderProjectSections(
  projects: Project[],
  groups: ProjectGroup[],
  sortByName: boolean,
) {
  const projectsByGroup = new Map(groups.map((group) => [group.id, [] as Project[]]));
  const ungrouped: Project[] = [];
  const autoCwdProjects: Project[] = [];
  for (const project of projects) {
    if (project.autoCwdName) {
      autoCwdProjects.push(project);
    } else if (project.groupId === null) {
      ungrouped.push(project);
    } else {
      projectsByGroup.get(project.groupId)?.push(project);
    }
  }

  // Quick-add project names follow the cwd, so keep that section in insertion order.
  if (sortByName) {
    ungrouped.sort(compareProjectNames);
    for (const list of projectsByGroup.values()) list.sort(compareProjectNames);
  }
  return { projectsByGroup, ungrouped, autoCwdProjects };
}
