import { useCallback, useEffect, useRef, useState } from 'react';
import type { CollectionItem, ItemFlags, ItemInput } from '../../shared/types';
import { api } from '../lib/api';

interface FlagUpdate {
  confirmed: ItemFlags;
  desired: ItemFlags;
  saving?: Promise<void>;
}

export function useCollection(enabled: boolean) {
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const changes = useRef(new Map<string, FlagUpdate>());
  const load = useRef(0);

  const reload = useCallback(async () => {
    const request = ++load.current;
    setLoading(true);
    setError('');
    try {
      const listed = await api.list();
      if (load.current === request) setItems(listed);
    } catch (error) {
      if (load.current === request) setError(error instanceof Error ? error.message : '加载失败');
    } finally {
      if (load.current === request) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void reload();
    else {
      load.current++;
      changes.current.clear();
      setItems([]);
      setLoading(false);
    }
  }, [enabled, reload]);

  async function save(input: ItemInput, id?: string) {
    if (id) await changes.current.get(id)?.saving;
    const item = await api.save(input, id);
    setItems((current) =>
      id ? current.map((value) => (value.id === id ? item : value)) : [item, ...current],
    );
    return item;
  }

  async function remove(id: string) {
    await changes.current.get(id)?.saving;
    await api.remove(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }
  const toggle = useCallback(
    (item: CollectionItem, field: keyof ItemFlags, onError: (message: string) => void) => {
      const { id } = item;
      let change = changes.current.get(id);
      if (!change) {
        const flags = { status: item.status, starred: item.starred };
        change = { confirmed: flags, desired: flags };
        changes.current.set(id, change);
      }
      const desired = { ...change.desired };
      if (field === 'starred') desired.starred = !desired.starred;
      else desired.status = desired.status === 'done' ? 'unread' : 'done';
      change.desired = desired;
      setItems((current) =>
        current.map((value) => (value.id === id ? { ...value, ...desired } : value)),
      );
      change.saving ??= persistFlags(id, change, onError);
    },
    [],
  );

  async function persistFlags(id: string, change: FlagUpdate, onError: (message: string) => void) {
    try {
      while (changes.current.get(id) === change) {
        const { confirmed, desired } = change;
        const patch: Partial<ItemFlags> = {};
        if (desired.status !== confirmed.status) patch.status = desired.status;
        if (desired.starred !== confirmed.starred) patch.starred = desired.starred;
        if (!Object.keys(patch).length) break;
        const saved = await api.updateFlags(id, patch);
        change.confirmed = { status: saved.status, starred: saved.starred };
        if (patch.status === undefined && change.desired.status === confirmed.status)
          change.desired = { ...change.desired, status: saved.status };
        if (patch.starred === undefined && change.desired.starred === confirmed.starred)
          change.desired = { ...change.desired, starred: saved.starred };
      }
      if (changes.current.get(id) === change) {
        setItems((current) =>
          current.map((item) => (item.id === id ? { ...item, ...change.confirmed } : item)),
        );
      }
    } catch (error) {
      if (changes.current.get(id) !== change) return;
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, ...change.confirmed } : item)),
      );
      onError(error instanceof Error ? error.message : '状态保存失败，请重试');
    } finally {
      if (changes.current.get(id) === change) changes.current.delete(id);
    }
  }

  return { items, loading, error, reload, save, remove, toggle };
}
