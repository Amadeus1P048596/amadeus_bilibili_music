export interface SelectedRemoteItem<Item> {
  readonly identity: string;
  readonly item: Item;
}

/** Keeps first-selection order while making remote identity the sole duplicate key. */
export function updateRemoteItemSelection<Item>(
  current: readonly SelectedRemoteItem<Item>[],
  candidate: SelectedRemoteItem<Item>,
  selected: boolean,
): readonly SelectedRemoteItem<Item>[] {
  const existingIndex = current.findIndex(
    ({ identity }) => identity === candidate.identity,
  );
  if (!selected) {
    return existingIndex < 0
      ? current
      : current.filter((_, index) => index !== existingIndex);
  }
  return existingIndex < 0 ? [...current, candidate] : current;
}
