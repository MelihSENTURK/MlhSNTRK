import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { confirm } from '@/lib/confirm';
import { Button, Chip, Field, Muted, Section, colors } from './ui';

type Item = { id: number; name: string };

/**
 * Seçilebilir liste; başlığın yanında "+" (yeni kayıt) ve "Düzenle" (listeden çıkarma) butonları.
 * Çıkarılan kayıt silinmez, pasife alınır; eski projelerde görünmeye devam eder.
 */
export function EditableChips({
  title,
  items,
  selected,
  onToggle,
  onAdd,
  onRemove,
  addLabel,
  searchable,
  labelOf,
  leading,
}: {
  title: string;
  items: Item[];
  selected: number[];
  onToggle: (id: number) => void;
  onAdd: (name: string) => Promise<string | null>;
  onRemove: (item: Item) => Promise<string | null>;
  addLabel: string;
  searchable?: boolean;
  /** Seçim modunda çip yazısı (ör. adım sayısıyla); verilmezse ad. */
  labelOf?: (item: Item) => string;
  /** Listenin başında gösterilecek sabit çip (ör. Varsayılan); çıkarılamaz. */
  leading?: React.ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const q = query.trim().toLocaleLowerCase('tr');
  const shown = q ? items.filter((i) => i.name.toLocaleLowerCase('tr').includes(q) || selected.includes(i.id)) : items;

  async function add() {
    const n = name.trim();
    if (!n) return setErr('Adı yazın');
    if (items.some((i) => i.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'))) return setErr('Bu ad listede zaten var');
    setBusy(true);
    const e = await onAdd(n);
    setBusy(false);
    if (e) return setErr(e);
    setName('');
    setErr('');
    setAdding(false);
  }

  async function remove(item: Item) {
    if (!(await confirm(`${item.name} listeden çıkarılsın mı?`, 'Eski projelerde görünmeye devam eder.', 'Çıkar'))) return;
    const e = await onRemove(item);
    setErr(e ?? '');
  }

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Section>{title}</Section>
        </View>
        <SmallButton label={editing ? 'Bitti' : 'Düzenle'} onPress={() => { setEditing(!editing); setAdding(false); }} />
        <SmallButton label="+" bold onPress={() => { setAdding(!adding); setEditing(false); setErr(''); }} />
      </View>

      {adding && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Field label={addLabel} value={name} onChangeText={setName} autoFocus onSubmitEditing={add} />
          </View>
          <Button title="Ekle" loading={busy} onPress={add} />
        </View>
      )}

      {searchable && items.length > 8 && !adding && (
        <Field label="" value={query} onChangeText={setQuery} placeholder="Ara..." />
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {!editing && leading}
        {shown.map((i) =>
          editing ? (
            <Chip key={i.id} label={`${i.name}  ✕`} onPress={() => remove(i)} />
          ) : (
            <Chip key={i.id} label={labelOf ? labelOf(i) : i.name} selected={selected.includes(i.id)} onPress={() => onToggle(i.id)} />
          ),
        )}
      </View>
      {editing && <Muted>Çıkarmak istediğinize dokunun.</Muted>}
      {!!err && <Text style={{ color: colors.red }}>{err}</Text>}
    </View>
  );
}

function SmallButton({ label, onPress, bold }: { label: string; onPress: () => void; bold?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        minWidth: 40,
        height: 36,
        paddingHorizontal: 12,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text style={{ color: colors.blue, fontWeight: bold ? '800' : '600', fontSize: bold ? 20 : 14 }}>{label}</Text>
    </Pressable>
  );
}
