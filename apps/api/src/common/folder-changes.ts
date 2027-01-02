type Editable = { parentId: string | null; name: string; color: string; visibleToStaff: boolean; accessRoles: string[]; sharedUserIds: string[] };
type Requested = { [K in keyof Editable]?: Editable[K] };

/** A folder as an edit leaves it. "All employees" and a list of roles exclude each other: choosing "all" empties the roles. */
export function folderAfter(current: Editable, input: Requested): Editable {
  const visibleToStaff = input.visibleToStaff ?? current.visibleToStaff;
  return {
    parentId: input.parentId === undefined ? current.parentId : input.parentId,
    name: input.name ?? current.name,
    color: input.color ?? current.color,
    visibleToStaff,
    accessRoles: visibleToStaff ? [] : (input.accessRoles ?? current.accessRoles),
    sharedUserIds: input.sharedUserIds ?? current.sharedUserIds,
  };
}

export function folderChanges(current: Editable, next: Editable) {
  return {
    accessChanged: next.visibleToStaff !== current.visibleToStaff || next.accessRoles.join() !== current.accessRoles.join() || next.sharedUserIds.join() !== current.sharedUserIds.join(),
    locationChanged: next.parentId !== current.parentId || next.name !== current.name,
  };
}
