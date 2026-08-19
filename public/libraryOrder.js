export function orderByPreferredKeys(items, preferredOrder, getKey) {
  const itemByKey = new Map(items.map((item) => [getKey(item), item]));
  const orderedKeys = [];
  const seen = new Set();

  for (const key of Array.isArray(preferredOrder) ? preferredOrder : []) {
    if (itemByKey.has(key) && !seen.has(key)) {
      orderedKeys.push(key);
      seen.add(key);
    }
  }

  for (const item of items) {
    const key = getKey(item);
    if (!seen.has(key)) {
      orderedKeys.push(key);
      seen.add(key);
    }
  }

  return orderedKeys.map((key) => itemByKey.get(key));
}

export function moveInOrder(order, draggedKey, targetKey, placeAfter = false) {
  const nextOrder = [...new Set(Array.isArray(order) ? order : [])]
    .filter((key) => key !== draggedKey);
  const targetIndex = nextOrder.indexOf(targetKey);

  if (targetIndex === -1) {
    nextOrder.push(draggedKey);
    return nextOrder;
  }

  nextOrder.splice(targetIndex + (placeAfter ? 1 : 0), 0, draggedKey);
  return nextOrder;
}

export function pinKeyFirst(items, pinnedKey, getKey) {
  const pinnedItem = items.find((item) => getKey(item) === pinnedKey);
  if (!pinnedItem) {
    return items;
  }

  return [pinnedItem, ...items.filter((item) => getKey(item) !== pinnedKey)];
}

export function pinKeysAfterFirst(items, firstKey, pinnedKeys, getKey) {
  const orderedItems = pinKeyFirst(items, firstKey, getKey);
  const firstItem = orderedItems.find((item) => getKey(item) === firstKey);
  const remainingItems = orderedItems.filter((item) => getKey(item) !== firstKey);
  const requestedPinnedKeys = Array.isArray(pinnedKeys) ? pinnedKeys : [];
  const requestedPinnedKeySet = new Set(requestedPinnedKeys);
  const pinnedItems = orderByPreferredKeys(
    remainingItems.filter((item) => requestedPinnedKeySet.has(getKey(item))),
    requestedPinnedKeys,
    getKey
  );
  const pinnedKeySet = new Set(pinnedItems.map(getKey));
  const movableItems = remainingItems.filter((item) => !pinnedKeySet.has(getKey(item)));

  return firstItem
    ? [firstItem, ...pinnedItems, ...movableItems]
    : [...pinnedItems, ...movableItems];
}

export function pinMatchingFirst(items, isPinned) {
  return [
    ...items.filter((item) => isPinned(item)),
    ...items.filter((item) => !isPinned(item))
  ];
}
