import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { confirm, notify } from '@/lib/confirm';
import { COATS, cansText, loadPaintLines, loadStock, num, type Coat, type PaintLine } from '@/lib/stock';
import { errorText, supabase } from '@/lib/supabase';
import { useLoad } from '@/lib/use-load';
import { Body, Button, Card, Chip, ErrorText, Field, Muted, Section, colors } from './ui';

/**
 * Proje boya ihtiyacı (ekran 8): kat başına boya, toplam miktar ve teneke sayısı.
 * Onaylı boya talepleri tüketim sayılır. Yönetici satır ekler / siler; diğerleri görür.
 */
export function ProjectPaints({ projectId, admin }: { projectId: number; admin: boolean }) {
  const { data, reload } = useLoad(() => loadPaintLines(projectId), [projectId]);
  const [adding, setAdding] = useState(false);
  const lines = data ?? [];
  if (!admin && !lines.length) return null;

  async function remove(l: PaintLine) {
    if (!(await confirm('Satır silinsin mi?', `${l.coat} · ${l.material}`, 'Sil'))) return;
    const { error } = await supabase.from('project_paints').delete().eq('id', l.id);
    if (error) notify('Olmadı', errorText(error));
    reload();
  }

  return (
    <View style={{ gap: 8 }}>
      <Section>Boya ihtiyacı</Section>
      {lines.length === 0 && <Muted>Henüz boya ihtiyacı girilmedi.</Muted>}
      {COATS.filter((c) => lines.some((l) => l.coat === c)).map((coat) => (
        <Card key={coat} style={{ gap: 8 }}>
          <Body bold>{coat}</Body>
          {lines
            .filter((l) => l.coat === coat)
            .map((l) => (
              <PaintRow key={l.id} l={l} onRemove={admin ? () => remove(l) : undefined} />
            ))}
        </Card>
      ))}
      {admin &&
        (adding ? (
          <AddPaint
            projectId={projectId}
            onDone={() => {
              setAdding(false);
              reload();
            }}
            onCancel={() => setAdding(false)}
          />
        ) : (
          <Button title="+ Boya ihtiyacı ekle" kind="ghost" onPress={() => setAdding(true)} />
        ))}
    </View>
  );
}

function PaintRow({ l, onRemove }: { l: PaintLine; onRemove?: () => void }) {
  const left = l.quantity - l.used;
  const pct = Math.min(1, l.used / l.quantity);
  const over = left < 0;
  const u = l.unit ?? '';
  const inCans = (q: number) => (l.can_size ? ` (${cansText(q / l.can_size)})` : '');
  return (
    <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Body>{l.material}</Body>
          <Muted>
            İhtiyaç {num(l.quantity)} {u}
            {l.cans ? ` · ${num(l.cans)} teneke × ${num(l.can_size ?? 0)} ${u}` : ''}
            {l.dft ? ` · ${num(Number(l.dft))} µm DFT` : ''}
          </Muted>
        </View>
        {onRemove && (
          <Pressable onPress={onRemove} hitSlop={8}>
            <Text style={{ color: colors.red, fontWeight: '700' }}>Sil</Text>
          </Pressable>
        )}
      </View>
      <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' }}>
        <View style={{ width: `${pct * 100}%`, height: 8, backgroundColor: over ? colors.red : colors.green }} />
      </View>
      <Muted>
        Kullanılan {num(l.used)} {u}
        {inCans(l.used)} · {over ? 'Aşım' : 'Kalan'} {num(Math.abs(left))} {u}
        {inCans(Math.abs(left))}
        {l.pending > 0 ? ` · onay bekleyen ${num(l.pending)} ${u}` : ''}
      </Muted>
      {!!l.reported && (
        <Muted>
          Personelin bildirdiği sarfiyat: {num(Number(l.reported))} {u}
          {inCans(Number(l.reported))}
        </Muted>
      )}
    </View>
  );
}

function AddPaint({ projectId, onDone, onCancel }: { projectId: number; onDone: () => void; onCancel: () => void }) {
  const { data, reload } = useLoad(loadStock, []);
  const paints = (data ?? []).filter((i) => i.category === 'Boya');
  const [coat, setCoat] = useState<Coat | null>(null);
  const [mid, setMid] = useState<number | null>(null);
  const [newName, setNewName] = useState<string | null>(null);
  const [newUnit, setNewUnit] = useState('lt');
  const [qty, setQty] = useState('');
  const [cans, setCans] = useState('');
  const [dft, setDft] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const paint = paints.find((p) => p.material_id === mid);
  const q = Number(qty.replace(',', '.'));
  const c = Number(cans.replace(',', '.'));

  async function addNew() {
    setErr('');
    const { data: id, error } = await supabase.rpc('add_paint', { p_name: newName, p_unit: newUnit });
    if (error) return setErr(errorText(error));
    setNewName(null);
    await reload();
    setMid(id as number);
  }

  async function save() {
    setErr('');
    if (!coat) return setErr('Katı seçin');
    if (!paint) return setErr('Boyayı seçin');
    if (!(q > 0)) return setErr('Miktarı yazın');
    if (cans.trim() && !(c > 0)) return setErr('Teneke sayısını kontrol edin');
    const d = Number(dft.replace(',', '.'));
    if (dft.trim() && !(d > 0)) return setErr('Mikronu kontrol edin');
    setBusy(true);
    const { error } = await supabase
      .from('project_paints')
      .insert({
        project_id: projectId,
        coat,
        material_id: paint.material_id,
        quantity: q,
        cans: c > 0 ? c : null,
        dft: dft.trim() ? d : null,
        sort_order: COATS.indexOf(coat),
      });
    setBusy(false);
    if (error) setErr(errorText(error));
    else onDone();
  }

  return (
    <Card style={{ gap: 10 }}>
      <Body bold>Boya ihtiyacı ekle</Body>
      <Muted>Kat</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {COATS.map((k) => (
          <Chip key={k} label={k} selected={coat === k} onPress={() => setCoat(k)} />
        ))}
      </View>
      <Muted>Boya</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {paints.map((p) => (
          <Chip
            key={p.material_id}
            label={p.name}
            selected={mid === p.material_id}
            onPress={() => setMid(p.material_id)}
          />
        ))}
        <Chip
          label="+ Yeni boya"
          selected={newName !== null}
          onPress={() => setNewName(newName === null ? '' : null)}
        />
      </View>
      {newName !== null && (
        <View style={{ gap: 8 }}>
          <Field label="Boya adı" value={newName} onChangeText={setNewName} placeholder="Ör. Epoksi astar RAL 7035" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['lt', 'kg'].map((u) => (
              <Chip key={u} label={u} selected={newUnit === u} onPress={() => setNewUnit(u)} />
            ))}
            <Button title="Boyayı ekle" kind="secondary" style={{ flex: 1 }} onPress={addNew} />
          </View>
        </View>
      )}
      {paint && (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Field
                label={`Toplam (${paint.unit ?? 'lt'})`}
                value={qty}
                onChangeText={setQty}
                keyboardType="decimal-pad"
                placeholder="200"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="Teneke sayısı"
                value={cans}
                onChangeText={setCans}
                keyboardType="decimal-pad"
                placeholder="10"
              />
            </View>
          </View>
          <Field
            label="İstenen kuru film kalınlığı (DFT, mikron)"
            value={dft}
            onChangeText={setDft}
            keyboardType="decimal-pad"
            placeholder="120"
          />
          {q > 0 && c > 0 && (
            <Muted>
              1 teneke = {num(q / c)} {paint.unit ?? ''}. Personel teneke bazlı (1, ½, ¼) talep eder.
            </Muted>
          )}
        </>
      )}
      <ErrorText>{err}</ErrorText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Vazgeç" kind="ghost" style={{ flex: 1 }} onPress={onCancel} />
        <Button title="Kaydet" kind="success" style={{ flex: 1 }} loading={busy} onPress={save} />
      </View>
    </Card>
  );
}
