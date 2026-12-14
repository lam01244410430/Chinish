import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ComponentProps, ReactNode } from "react";
import type { readAdminWord } from "@/server/admin-dictionary-read";
import { Badge } from "@/components/admin/ui/badge";
import { Button } from "@/components/admin/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/admin/ui/card";
import { Input } from "@/components/admin/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/admin/ui/native-select";
import { Textarea } from "@/components/admin/ui/textarea";
import { EditorForm, SummaryField } from "./editor-form";
import { wordHref } from "@/lib/word-url";

type Word = NonNullable<Awaited<ReturnType<typeof readAdminWord>>>;
type Sense = Word["senses"][number];
type Example = Word["examples"][number];
type Relation = Word["outgoingRelations"][number];
type Translate = Awaited<ReturnType<typeof getTranslations<"admin.dictionary">>>;

function Field({ label, multiline, ...props }: ComponentProps<typeof Input> & { label: string; multiline?: boolean }) {
  return (
    <label className="grid min-w-0 gap-1 text-sm font-medium">
      {label}
      {multiline
        ? <Textarea aria-label={label} name={props.name} defaultValue={props.defaultValue} maxLength={props.maxLength} required={props.required} />
        : <Input {...props} aria-label={label} />}
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader><CardTitle><h2>{title}</h2></CardTitle></CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

function Expandable({ title, children, source }: { title: string; children: ReactNode; source?: string }) {
  return (
    <details className="min-w-0 rounded-md border">
      <summary className="cursor-pointer break-words px-3 py-2 text-sm font-medium">
        {title} {source && <Badge variant="secondary">{source}</Badge>}
      </summary>
      <div className="space-y-3 border-t p-3">{children}</div>
    </details>
  );
}

function sourceLabel(t: Translate, source: string) {
  return source === "admin" ? t("manual") : source;
}

function SenseForm({ word, sense, t }: { word: Word; sense?: Sense; t: Translate }) {
  const ordinal = word.senses.reduce((max, item) => Math.max(max, item.ordinal), 0) + 1;
  return (
    <EditorForm wordId={word.id} operation="saveSense" deleteOperation={sense ? "deleteSense" : undefined} reset={!sense}>
      {sense && <input type="hidden" name="id" value={sense.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("ordinal")} name="ordinal" type="number" min={1} max={10_000} required defaultValue={sense?.ordinal ?? ordinal} />
        <Field label={t("pos")} name="pos" maxLength={120} defaultValue={sense?.pos ?? ""} />
        <Field label={t("meaningVi")} name="meaningVi" multiline maxLength={2000} defaultValue={sense?.meaningVi ?? ""} />
        <Field label={t("meaningEn")} name="meaningEn" multiline maxLength={2000} defaultValue={sense?.meaningEn ?? ""} />
        <Field label={t("definitionZh")} name="definitionZh" multiline maxLength={2000} defaultValue={sense?.definitionZh ?? ""} />
        <Field label={t("grammar")} name="grammarPattern" multiline maxLength={1000} defaultValue={sense?.grammarPattern ?? ""} />
      </div>
      <p className="text-xs text-muted-foreground">{t("senseHelp")}</p>
    </EditorForm>
  );
}

function ExampleForm({ word, example, t }: { word: Word; example?: Example; t: Translate }) {
  return (
    <EditorForm wordId={word.id} operation="saveExample" deleteOperation={example ? "deleteExample" : undefined} reset={!example}>
      {example && <input type="hidden" name="id" value={example.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("textZh")} name="textZh" multiline required maxLength={2000} defaultValue={example?.textZh} />
        <Field label={t("pinyin")} name="pinyin" maxLength={1000} defaultValue={example?.pinyin ?? ""} />
        <Field label={t("translationVi")} name="translationVi" multiline maxLength={2000} defaultValue={example?.translationVi ?? ""} />
        <Field label={t("translationEn")} name="translationEn" multiline maxLength={2000} defaultValue={example?.translationEn ?? ""} />
        <label className="grid gap-1 text-sm font-medium">{t("sense")}
          <NativeSelect aria-label={t("sense")} name="senseId" defaultValue={example?.senseId ?? ""}>
            <NativeSelectOption value="">{t("wholeWord")}</NativeSelectOption>
            {word.senses.map((sense) => <NativeSelectOption key={sense.id} value={sense.id}>{senseTitle(sense, t)}</NativeSelectOption>)}
          </NativeSelect>
        </label>
      </div>
    </EditorForm>
  );
}

function RelationForm({ word, relation, t }: { word: Word; relation?: Relation; t: Translate }) {
  return (
    <EditorForm wordId={word.id} operation="saveRelation" deleteOperation={relation ? "deleteRelation" : undefined} reset={!relation}>
      {relation && <>
        <input type="hidden" name="oldKind" value={relation.kind} />
        <input type="hidden" name="oldRelatedWordId" value={relation.relatedWordId} />
      </>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">{t("kind")}
          <NativeSelect aria-label={t("kind")} name="kind" defaultValue={relation?.kind ?? "SYNONYM"}>
            <NativeSelectOption value="SYNONYM">{t("kinds.SYNONYM")}</NativeSelectOption>
            <NativeSelectOption value="ANTONYM">{t("kinds.ANTONYM")}</NativeSelectOption>
          </NativeSelect>
        </label>
        <Field label={t("relatedWordId")} name="relatedWordId" defaultValue={relation?.relatedWordId} required maxLength={128} />
      </div>
      <Link href="/admin/dictionary" target="_blank" rel="noreferrer" className="block text-sm text-primary underline">{t("findRelated")}</Link>
    </EditorForm>
  );
}

function CharHanvietForm({ word, row, t }: {
  word: Word;
  row?: Word["charHanviet"][number];
  t: Translate;
}) {
  return (
    <EditorForm wordId={word.id} operation="saveCharHanviet" reset={!row}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("char")} name="char" required maxLength={8} defaultValue={row?.char ?? [...word.simplified][0] ?? ""} />
        <Field label={t("charPinyin")} name="pinyin" maxLength={32} defaultValue={row?.pinyin ?? ""} />
        <label className="grid gap-1 text-sm font-medium">{t("charKind")}
          <NativeSelect aria-label={t("charKind")} name="kind" defaultValue={row?.kind ?? "pinyin"}>
            <NativeSelectOption value="pinyin">{t("charKinds.pinyin")}</NativeSelectOption>
            <NativeSelectOption value="general">{t("charKinds.general")}</NativeSelectOption>
          </NativeSelect>
        </label>
        <Field label={t("hanviet")} name="hanviet" required maxLength={120} defaultValue={row?.hanviet ?? ""} />
        <label className="grid gap-1 text-sm font-medium">{t("charStatus")}
          <NativeSelect aria-label={t("charStatus")} name="status" defaultValue={row?.status ?? "certain"}>
            <NativeSelectOption value="certain">{t("charStatuses.certain")}</NativeSelectOption>
            <NativeSelectOption value="rule-inferred">{t("charStatuses.rule-inferred")}</NativeSelectOption>
            <NativeSelectOption value="provisional">{t("charStatuses.provisional")}</NativeSelectOption>
          </NativeSelect>
        </label>
      </div>
    </EditorForm>
  );
}

function senseTitle(sense: Sense, t: Translate) {
  return t("senseTitle", { ordinal: sense.ordinal, text: (sense.meaningVi ?? sense.meaningEn ?? sense.definitionZh ?? "").slice(0, 100) });
}

export async function WordEditor({ word }: { word: Word | null }) {
  const t = await getTranslations("admin.dictionary");
  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <h1 className="break-words text-3xl font-semibold tracking-tight">{word ? t("editWord", { word: word.simplified }) : t("newWord")}</h1>
          {word && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <code className="break-all">{word.id}</code>
            <Badge variant="secondary">{sourceLabel(t, word.source)}</Badge>
            {word.protected && <Badge variant="outline">{t("protected")}</Badge>}
          </div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline"><Link href="/admin/dictionary">{t("back")}</Link></Button>
          {word && <Button asChild variant="outline"><Link href={wordHref(word.simplified, word.pinyinNumbered, word.traditional)} target="_blank" rel="noreferrer">{t("preview")}</Link></Button>}
        </div>
      </div>

      <Section title={t("wordDetails")}>
        <EditorForm wordId={word?.id ?? null} operation="saveWord" deleteOperation={word ? "deleteWord" : undefined} reset>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("simplified")} name="simplified" defaultValue={word?.simplified} required maxLength={120} />
            <Field label={t("traditional")} name="traditional" defaultValue={word?.traditional} required maxLength={120} />
            <Field label={t("pinyinNumbered")} name="pinyinNumbered" defaultValue={word?.pinyinNumbered} required maxLength={240} />
            <Field label={t("posList")} name="pos" defaultValue={word?.pos.join(", ")} maxLength={512} />
            <Field label={t("hanviet")} name="hanviet" defaultValue={word?.hanviet ?? ""} maxLength={240} />
            <SummaryField label={t("meaningViLines")} name="meaningVi" value={word?.meaningVi.join("\n") ?? ""} />
            <SummaryField label={t("meaningEnLines")} name="meaningEn" value={word?.meaningEn.join("\n") ?? ""} />
          </div>
        </EditorForm>
      </Section>

      {word && <>
        <Section title={t("charHanviet")}>
          {word.charHanviet.map((row) => (
            <Expandable
              key={`${row.char}|${row.pinyin}|${row.kind}`}
              title={`${row.char}${row.pinyin ? ` · ${row.pinyin}` : ""} · ${row.hanviet}`}
            ><CharHanvietForm word={word} row={row} t={t} /></Expandable>
          ))}
          <Expandable title={t("addCharHanviet")}><CharHanvietForm word={word} t={t} /></Expandable>
        </Section>
        <Section title={t("senses")}>
          {word.senses.map((sense) => (
            <Expandable key={sense.id} title={senseTitle(sense, t)} source={sourceLabel(t, sense.source)}><SenseForm word={word} sense={sense} t={t} /></Expandable>
          ))}
          <Expandable title={t("addSense")}><SenseForm word={word} t={t} /></Expandable>
        </Section>
        <Section title={t("examples")}>
          {word.examples.map((example) => (
            <Expandable key={example.id} title={example.textZh.slice(0, 120)} source={sourceLabel(t, example.source)}><ExampleForm word={word} example={example} t={t} /></Expandable>
          ))}
          <Expandable title={t("addExample")}><ExampleForm word={word} t={t} /></Expandable>
        </Section>
        <Section title={t("relations")}>
          {word.outgoingRelations.map((relation) => (
            <Expandable key={`${relation.kind}:${relation.relatedWordId}`} title={t("relationTitle", {
              kind: t(`kinds.${relation.kind}`), word: `${relation.relatedWord.simplified} · ${relation.relatedWord.pinyinMarks}`,
            })} source={sourceLabel(t, relation.source)}>
              <RelationForm word={word} relation={relation} t={t} />
            </Expandable>
          ))}
          <Expandable title={t("addRelation")}><RelationForm word={word} t={t} /></Expandable>
        </Section>
        <Section title={t("terms")}>
          {word.hskTerms.length ? <ul className="space-y-2 text-sm">{word.hskTerms.map((term) => (
            <li className="flex flex-wrap items-center gap-2" key={term.id}>
              <Badge variant="secondary">{t("band", { level: term.levelLabel })}</Badge>
              <span>{term.simplifiedRaw} · {term.pinyinRaw}</span>
              <code className="break-all text-muted-foreground">{term.id}</code>
            </li>
          ))}</ul> : <p className="text-sm text-muted-foreground">{t("noTerms")}</p>}
          <Expandable title={t("assignTerm")}>
            <p className="text-sm text-muted-foreground">{t("assignHelp")}</p>
            <EditorForm wordId={word.id} operation="assignTerm" reset>
              <Field label={t("termId")} name="termId" required maxLength={128} />
            </EditorForm>
          </Expandable>
        </Section>
      </>}
    </div>
  );
}
