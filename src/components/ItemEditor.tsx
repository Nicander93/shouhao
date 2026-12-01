import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Link, LoaderCircle, Sparkles, X } from 'lucide-react';
import type { CollectionItem, ContentType, ItemInput, LinkPreview } from '../../shared/types';
import { Dialog } from './Dialog';
import { api } from '../lib/api';
import { emptyItem, itemInput, readImage, typeLabels } from '../lib/content';

const editorModes = { link: '链接', note: '速记', image: '图片', place: '地点' } as const;
type EditorMode = keyof typeof editorModes;

const previewTextFields = ['title', 'description', 'address', 'cover', 'source', 'author'] as const;

// 手动改过的字段保留。链接换了、且当前值仍是上一次识别填上的，才允许新结果替换。
function applyPreview(
  current: ItemInput,
  preview: LinkPreview,
  previous: LinkPreview | undefined,
  editedFields: Set<keyof ItemInput>,
): ItemInput {
  const next = { ...current, url: preview.url };

  for (const key of previewTextFields) {
    const value = preview[key] || '';
    if (
      !editedFields.has(key) &&
      (value || (preview.url !== previous?.url && current[key] === previous?.[key]))
    )
      next[key] = value;
  }

  if (current.type !== 'place' && !editedFields.has('type')) next.type = preview.type;

  if (!editedFields.has('tags')) {
    next.tags = [
      ...new Set([...current.tags.filter((tag) => !previous?.tags.includes(tag)), ...preview.tags]),
    ].slice(0, 20);
  }

  return next;
}

interface Props {
  item?: CollectionItem;
  initialType?: ContentType;
  aiEnabled: boolean;
  onClose: () => void;
  onSave: (input: ItemInput, id?: string) => Promise<CollectionItem>;
}

export function ItemEditor({ item, initialType, aiEnabled, onClose, onSave }: Props) {
  const [initial] = useState(() => (item ? itemInput(item) : emptyItem(initialType)));
  const [form, setForm] = useState<ItemInput>(initial);
  const type = item?.type ?? initialType;
  const [mode, setMode] = useState<EditorMode>(
    type === 'note' || type === 'image' || type === 'place' ? type : 'link',
  );
  const hasLinkField = mode === 'link' || mode === 'place';
  const [linkText, setLinkText] = useState(item?.url || '');
  const hasUrl = /https?:\/\/[^\s<>"“”]+/i.test(linkText);
  const [tagText, setTagText] = useState('');
  const [imageCover, setImageCover] = useState(type === 'image' ? initial.cover : '');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [completed, setCompleted] = useState(false);

  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [suggestion, setSuggestion] = useState<Awaited<ReturnType<typeof api.organize>>>();

  const abort = useRef<AbortController | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const editedFields = useRef(
    new Set<keyof ItemInput>(
      item ? [...previewTextFields.filter((key) => item[key]), 'type', 'tags'] : [],
    ),
  );
  const lastPreview = useRef<LinkPreview | undefined>(undefined);
  const identifiedText = useRef<string | undefined>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const keepEditingRef = useRef<HTMLButtonElement>(null);
  const discardOpener = useRef<HTMLElement>(null);
  const dirty =
    !completed &&
    (linkText !== initial.url ||
      Boolean(tagText.trim()) ||
      (form.type !== initial.type && editedFields.current.has('type')) ||
      imageCover !== (type === 'image' ? initial.cover : '') ||
      JSON.stringify({ ...form, type: initial.type }) !== JSON.stringify(initial));

  useEffect(
    () => () => {
      abort.current?.abort();
      clearTimeout(previewTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    if (confirmDiscard) keepEditingRef.current?.focus();
  }, [confirmDiscard]);

  function canClose() {
    if (busy === 'save') return false;
    if (confirmDiscard) {
      keepEditing();
      return false;
    }
    if (!dirty) {
      cancelWork();
      return true;
    }
    if (document.activeElement instanceof HTMLElement)
      discardOpener.current = document.activeElement;
    setConfirmDiscard(true);
    return false;
  }

  function keepEditing() {
    setConfirmDiscard(false);
    discardOpener.current?.focus({ preventScroll: true });
  }

  function cancelWork() {
    clearTimeout(previewTimer.current);
    abort.current?.abort();
  }

  function update<K extends keyof ItemInput>(key: K, value: ItemInput[K]) {
    editedFields.current.add(key);
    setForm((current) => ({ ...current, [key]: value }));
  }

  function switchMode(next: typeof mode) {
    if (next === mode) return;
    clearTimeout(previewTimer.current);
    abort.current?.abort();
    setMode(next);
    if (busy === 'preview') setBusy('');
    setSuggestion(undefined);
    setNotice('');
    setError('');
    if (next === 'link' && ['place', 'note', 'image'].includes(form.type)) {
      setForm((current) => ({ ...current, type: 'webpage' }));
      if (form.type === 'place') editedFields.current.add('type');
    }
  }

  function changeLink(text: string) {
    clearTimeout(previewTimer.current);
    abort.current?.abort();
    const previous = lastPreview.current;
    if (previous && identifiedText.current !== text) {
      setForm((current) => {
        const next = { ...current };
        for (const key of previewTextFields) {
          if (!editedFields.current.has(key) && current[key] === previous[key]) next[key] = '';
        }
        if (!editedFields.current.has('tags'))
          next.tags = current.tags.filter((tag) => !previous.tags.includes(tag));
        if (!editedFields.current.has('type') && mode === 'link') next.type = 'webpage';
        return next;
      });
    }
    setLinkText(text);
    setNotice('');
    setError('');
    setSuggestion(undefined);
    identifiedText.current = undefined;
    if (busy === 'preview') setBusy('');
  }

  async function identify(text = linkText) {
    clearTimeout(previewTimer.current);
    setBusy('preview');
    setError('');
    setNotice('');
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    try {
      const preview = await api.preview(text, controller.signal);
      if (controller.signal.aborted) return;
      if (preview.type === 'place' && !editedFields.current.has('type')) setMode('place');
      const previousPreview = lastPreview.current;
      lastPreview.current = preview;
      identifiedText.current = text;
      setForm((current) => applyPreview(current, preview, previousPreview, editedFields.current));
      setNotice(preview.warning || '已自动提取标题、封面等信息，可修改后收藏');
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '识别失败');
    } finally {
      if (abort.current === controller && !controller.signal.aborted) setBusy('');
    }
  }

  async function upload(file?: File) {
    if (!file) return;
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setBusy('upload');
    setError('');
    try {
      const data = await readImage(file);
      if (controller.signal.aborted) return;
      const result = await api.upload(data, file.name, controller.signal);
      if (controller.signal.aborted) return;
      setImageCover(result.url);
      setForm((current) =>
        current.title || editedFields.current.has('title')
          ? current
          : {
              ...current,
              title: file.name.replace(/\.[^.]+$/, ''),
            },
      );
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : '上传失败');
    } finally {
      if (abort.current === controller && !controller.signal.aborted) setBusy('');
    }
  }

  async function organize() {
    setBusy('ai');
    setError('');
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    try {
      const result = await api.organize(
        { title: form.title, content: form.content, description: form.description },
        controller.signal,
      );
      if (!controller.signal.aborted) setSuggestion(result);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setError(error instanceof Error ? error.message : '整理失败');
    } finally {
      if (abort.current === controller && !controller.signal.aborted) setBusy('');
    }
  }

  function addTags(text: string) {
    const tags = text
      .split(/[,，\n]/)
      .map((tag) => tag.trim().replace(/^#/, ''))
      .filter(Boolean);
    update('tags', [...new Set([...form.tags, ...tags])].slice(0, 20));
    setTagText('');
  }

  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (completed || busy === 'save' || busy === 'upload') return;
    setError('');
    if (!form.title.trim()) {
      setError(mode === 'place' ? '请填写地点名称' : '请填写标题');
      event.currentTarget.querySelector<HTMLInputElement>('#title')?.focus();
      return;
    }
    if (mode === 'image' && !imageCover) {
      setError('请选择图片');
      event.currentTarget.querySelector<HTMLButtonElement>('.image-picker')?.focus();
      return;
    }
    if (mode === 'note' && !form.content.trim()) {
      setError('请填写速记内容');
      return;
    }
    const tags = [
      ...new Set([
        ...form.tags,
        ...tagText
          .split(/[,，\n]/)
          .map((value) => value.trim().replace(/^#/, ''))
          .filter(Boolean),
      ]),
    ].slice(0, 20);
    const payload = {
      ...form,
      type: mode === 'link' ? form.type : mode,
      title: form.title.trim(),
      tags,
      content: mode === 'note' ? form.content : (item?.content ?? ''),
      address: mode === 'place' ? form.address : (item?.address ?? ''),
      url: item?.url ?? '',
      cover: mode === 'image' ? imageCover : hasLinkField ? form.cover : (item?.cover ?? ''),
      source: hasLinkField ? form.source : (item?.source ?? ''),
      author: hasLinkField ? form.author : (item?.author ?? ''),
    };
    if (hasLinkField) {
      const match = linkText.match(/https?:\/\/[^\s<>"“”]+/i);
      if (!match && (mode === 'link' || linkText.trim())) {
        setError('请填写链接');
        event.currentTarget.querySelector<HTMLTextAreaElement>('#link')?.focus();
        return;
      }
      payload.url =
        identifiedText.current === linkText
          ? form.url
          : match?.[0].replace(/[，。；、）)\]】]+$/g, '') || '';
    }
    clearTimeout(previewTimer.current);
    abort.current?.abort();
    setBusy('save');
    try {
      await onSave(payload, item?.id);
      setCompleted(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : '保存失败');
    } finally {
      setBusy('');
    }
  }

  return (
    <Dialog
      title={item ? '编辑收藏' : '添加收藏'}
      onClose={onClose}
      onBeforeClose={canClose}
      completed={completed}
      className="editor-dialog"
    >
      {confirmDiscard && (
        <div className="discard-confirm notice" role="group" aria-label="未保存的更改">
          <span>还有未保存的更改。</span>
          <button
            ref={keepEditingRef}
            type="button"
            className="button button--secondary"
            onClick={keepEditing}
          >
            继续编辑
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              cancelWork();
              setCompleted(true);
            }}
          >
            放弃更改
          </button>
        </div>
      )}
      {!item && (
        <div className="editor__tabs" role="tablist" aria-label="收藏方式">
          {(Object.keys(editorModes) as EditorMode[]).map((value, index, modes) => (
            <button
              type="button"
              role="tab"
              aria-selected={mode === value}
              tabIndex={mode === value ? 0 : -1}
              key={value}
              onClick={() => switchMode(value)}
              onKeyDown={(event) => {
                const targets = {
                  ArrowLeft: (index + modes.length - 1) % modes.length,
                  ArrowRight: (index + 1) % modes.length,
                  Home: 0,
                  End: modes.length - 1,
                };
                const next = targets[event.key as keyof typeof targets];
                if (next === undefined) return;
                event.preventDefault();
                switchMode(modes[next]);
                event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
              }}
              disabled={busy === 'save' || busy === 'upload' || busy === 'ai'}
            >
              {editorModes[value]}
            </button>
          ))}
        </div>
      )}
      <form className="editor" onSubmit={submit} aria-busy={busy === 'save'}>
        <fieldset className="editor__fields" disabled={busy === 'save' || completed}>
          {hasLinkField && (
            <div className="field">
              <label htmlFor="link">
                {mode === 'place' ? '地点链接（可选）' : '链接或分享文字'}
              </label>
              <div className="link-input">
                <textarea
                  id="link"
                  rows={2}
                  value={linkText}
                  inputMode="url"
                  name="link"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(event) => {
                    const text = event.target.value;
                    changeLink(text);
                    if (/https?:\/\/[^/\s]+\.[^\s]+/i.test(text)) {
                      previewTimer.current = setTimeout(() => void identify(text), 550);
                    }
                  }}
                  onPaste={(event) => {
                    if (item) return;
                    const pasted = event.clipboardData.getData('text');
                    const input = event.currentTarget;
                    const text =
                      linkText.slice(0, input.selectionStart) +
                      pasted +
                      linkText.slice(input.selectionEnd);
                    if (!/https?:\/\//i.test(text) || text.length > 6000) return;
                    event.preventDefault();
                    changeLink(text);
                    void identify(text);
                  }}
                  placeholder={
                    mode === 'place'
                      ? '粘贴高德地图、大众点评等分享内容'
                      : '粘贴链接，也可以粘贴 App 的分享文字'
                  }
                  maxLength={6000}
                  required={mode === 'link'}
                  readOnly={busy === 'save' || busy === 'ai'}
                />
                {hasUrl && (
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() => void identify()}
                    disabled={Boolean(busy)}
                  >
                    {busy === 'preview' ? (
                      <LoaderCircle className="spin" size={16} />
                    ) : (
                      <Link size={16} />
                    )}
                    {busy === 'preview' ? '正在识别…' : '识别'}
                  </button>
                )}
              </div>
            </div>
          )}
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
          {mode === 'image' && (
            <>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                hidden
                ref={fileRef}
                onChange={(event) => {
                  void upload(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
              <button
                type="button"
                className="image-picker"
                onClick={() => fileRef.current?.click()}
                disabled={Boolean(busy)}
              >
                {imageCover ? (
                  <img src={imageCover} alt="已选择的图片" />
                ) : (
                  <>
                    <ImagePlus size={30} />
                    <span>{busy === 'upload' ? '正在上传…' : '选择图片'}</span>
                    <small>PNG、JPG、WebP、GIF · 最多 8 MB</small>
                  </>
                )}
              </button>
            </>
          )}
          {mode === 'note' && (
            <div className="field">
              <label htmlFor="content">速记内容</label>
              <textarea
                id="content"
                rows={6}
                value={form.content}
                onChange={(event) => {
                  const content = event.target.value;
                  setForm((current) => ({
                    ...current,
                    content,
                    title: editedFields.current.has('title')
                      ? current.title
                      : (
                          content
                            .split(/\r?\n/)
                            .find((line) => line.trim())
                            ?.trim() || ''
                        ).slice(0, 48),
                  }));
                }}
                placeholder="记下现在的想法…"
                maxLength={100_000}
                required
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="title">{mode === 'place' ? '地点名称' : '标题'}</label>
            <input
              id="title"
              value={form.title}
              onChange={(event) => update('title', event.target.value)}
              placeholder={
                mode === 'place'
                  ? '餐厅、景点或想去的地方'
                  : mode === 'note'
                    ? '给这段想法起个名字'
                    : '收藏标题'
              }
              maxLength={300}
              required
            />
          </div>
          {mode === 'place' && (
            <div className="field">
              <label htmlFor="address">地址（可选）</label>
              <input
                id="address"
                value={form.address}
                onChange={(event) => update('address', event.target.value)}
                maxLength={500}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="description">{mode === 'note' ? '摘要（可选）' : '描述 / 备注'}</label>
            <textarea
              id="description"
              rows={3}
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              placeholder="为什么想留下它？"
              maxLength={5000}
            />
          </div>
          {hasLinkField && (
            <>
              <details className="editor__extra">
                <summary>{mode === 'link' ? '更多选项' : '来源与封面'}</summary>
                {mode === 'link' && (
                  <div className="editor__row">
                    <div className="field">
                      <label htmlFor="type">内容类型</label>
                      <select
                        id="type"
                        value={form.type}
                        onChange={(event) => update('type', event.target.value as ContentType)}
                      >
                        {(['webpage', 'article', 'video', 'audio'] as const).map((type) => (
                          <option value={type} key={type}>
                            {typeLabels[type]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="author">作者（可选）</label>
                      <input
                        id="author"
                        value={form.author}
                        onChange={(event) => update('author', event.target.value)}
                        maxLength={200}
                      />
                    </div>
                  </div>
                )}
                <div className="field">
                  <label htmlFor="source">来源</label>
                  <input
                    id="source"
                    value={form.source}
                    onChange={(event) => update('source', event.target.value)}
                    maxLength={200}
                  />
                </div>
                <div className="field">
                  <label htmlFor="cover">封面链接</label>
                  <input
                    id="cover"
                    value={form.cover}
                    onChange={(event) => update('cover', event.target.value)}
                    placeholder="https://…"
                    maxLength={2048}
                  />
                </div>
                {form.cover && (
                  <img
                    className="editor__cover"
                    src={form.cover}
                    alt="封面预览"
                    referrerPolicy="no-referrer"
                  />
                )}
              </details>
            </>
          )}
          <div className="field">
            <label htmlFor="tags">标签</label>
            <div className="tag-editor">
              {form.tags.map((tag) => (
                <span key={tag}>
                  #{tag}
                  <button
                    type="button"
                    onClick={() =>
                      update(
                        'tags',
                        form.tags.filter((value) => value !== tag),
                      )
                    }
                    aria-label={`移除标签 ${tag}`}
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
              <input
                id="tags"
                value={tagText}
                onChange={(event) => setTagText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addTags(tagText);
                  }
                }}
                placeholder="输入标签，回车添加"
                maxLength={600}
              />
            </div>
            <small>多个标签可用逗号分开</small>
          </div>
          {aiEnabled && (form.title || form.content) && (
            <div className="editor__ai">
              <button
                type="button"
                className="text-button"
                onClick={organize}
                disabled={Boolean(busy)}
              >
                <Sparkles size={16} />
                {busy === 'ai' ? '正在整理…' : 'AI 整理'}
              </button>
            </div>
          )}
          {suggestion && (
            <div className="ai-suggestion">
              <strong>{suggestion.title}</strong>
              <p>{suggestion.description}</p>
              <div className="item-card__tags">
                {suggestion.tags.map((tag) => (
                  <span key={tag}>#{tag}</span>
                ))}
              </div>
              <button
                type="button"
                className="button button--secondary"
                onClick={() => {
                  setForm((current) => ({
                    ...current,
                    title: suggestion.title,
                    description: suggestion.description,
                    tags: [...new Set([...current.tags, ...suggestion.tags])].slice(0, 20),
                  }));
                  setSuggestion(undefined);
                }}
              >
                采用建议
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => setSuggestion(undefined)}
              >
                忽略
              </button>
            </div>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="editor__actions">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={form.status === 'done'}
                onChange={(event) => update('status', event.target.checked ? 'done' : 'unread')}
              />
              {mode === 'place' ? '已经去过' : '已经看过'}
            </label>
            <div>
              <button
                type="button"
                className="button button--secondary"
                onClick={() => {
                  if (canClose()) setCompleted(true);
                }}
              >
                取消
              </button>
              <button
                type="submit"
                className="button button--primary"
                disabled={
                  completed ||
                  ['save', 'upload'].includes(busy) ||
                  (busy === 'preview' && !form.title.trim())
                }
              >
                {busy === 'save' ? '正在保存…' : item ? '保存修改' : '收藏'}
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </Dialog>
  );
}
