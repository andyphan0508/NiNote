import { openUrl } from '@tauri-apps/plugin-opener';
import { useState, type ReactNode } from 'react';
import { errText, t } from '../lib/i18n';
import { api } from '../lib/ipc';
import { testNotification } from '../lib/notify';
import { ACCENTS, SIDEBAR_STYLES, resetTheme, setTheme, useTheme, type ThemeState } from '../lib/theme';
import { APP_VERSION, RELEASES_URL, latestRelease } from '../lib/updates';
import { Icon, PageHeader } from '../ui';
import { SHORTCUTS } from './shortcuts';

type Opt<K extends keyof ThemeState> = [ThemeState[K], string];

/** Segmented control bound to one setting */
function Seg<K extends keyof ThemeState>({ k, opts, label }: { k: K; opts: Opt<K>[]; label: string }) {
  const s = useTheme();
  return (
    <div className="theme-segmented set-seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${opts.length}, 1fr)` }}>
      {opts.map(([v, l]) => (
        <button key={String(v)} type="button" aria-pressed={s[k] === v} onClick={() => setTheme({ [k]: v } as Partial<ThemeState>)}>{l}</button>
      ))}
    </div>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="set-copy">
        <strong>{title}</strong>
        {desc && <small>{desc}</small>}
      </div>
      <div className="set-ctl">{children}</div>
    </div>
  );
}

function Toggle({ k, title, desc }: { k: { [P in keyof ThemeState]: ThemeState[P] extends boolean ? P : never }[keyof ThemeState]; title: string; desc?: string }) {
  const s = useTheme();
  return (
    <Row title={title} desc={desc}>
      <input type="checkbox" role="switch" className="switch" aria-label={title} checked={s[k]} onChange={(e) => setTheme({ [k]: e.target.checked })} />
    </Row>
  );
}

function Section({ id, title, icon, children }: { id: string; title: string; icon: Parameters<typeof Icon>[0]['name']; children: ReactNode }) {
  return (
    <section className="card set-card" aria-labelledby={`set-${id}`}>
      <h2 id={`set-${id}`} className="set-title"><Icon name={icon} />{title}</h2>
      {children}
    </section>
  );
}

function Updates() {
  const s = useTheme();
  const [state, setStateText] = useState<{ text: string; url?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const r = await latestRelease();
      if (!r) setStateText({ text: t('Chưa có bản phát hành nào.') });
      else if (r.newer) setStateText({ text: t('Có bản mới: {name}', { name: r.name }), url: r.url });
      else setStateText({ text: t('Bạn đang dùng bản mới nhất ({name}).', { name: r.name }) });
    } catch (e) {
      setStateText({ text: t('Không kiểm tra được: {err}', { err: errText(e) }) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section id="updates" title={t('Cập nhật')} icon="recovery">
      <Row title={t('Phiên bản đang dùng')} desc={t('DeckNote kiểm tra bản mới trên trang phát hành GitHub; không gửi dữ liệu nào của bạn.')}>
        <code className="set-ver">{APP_VERSION}</code>
        <button type="button" disabled={busy} onClick={() => void check()}>{busy ? t('Đang kiểm tra…') : t('Kiểm tra cập nhật')}</button>
      </Row>
      {state && (
        <p className="set-note" role="status">
          {state.text}{' '}
          {state.url && <button type="button" className="btn-link" onClick={() => void openUrl(state.url!).catch(() => {})}>{t('Mở trang tải về')}</button>}
        </p>
      )}
      <Toggle k="updateCheck" title={t('Tự kiểm tra khi mở app')} desc={t('Báo trong chuông thông báo khi có bản mới.')} />
      <Row title={t('Lịch sử phát hành')}>
        <button type="button" className="btn-subtle" onClick={() => void openUrl(RELEASES_URL).catch(() => {})}><Icon name="open" />GitHub Releases</button>
      </Row>
      {s.updateCheck && <p className="set-note muted">{t('Cần kết nối mạng; khi offline app vẫn chạy bình thường.')}</p>}
    </Section>
  );
}

/** Local AI: an OpenAI-compatible server on this computer or the LAN. Off by default; notes never go further. */
function AiSettings() {
  const s = useTheme();
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    try {
      const m = await api.aiModels(s.aiUrl);
      setModels(m);
      if (!s.aiModel && m.length) setTheme({ aiModel: m[0] });
      setStatus(m.length ? t('Đã kết nối: {n} model.', { n: m.length }) : t('Đã kết nối, nhưng máy chủ chưa có model nào.'));
    } catch (e) {
      setStatus(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section id="ai" title={t('AI cục bộ')} icon="edit">
      <Toggle k="aiEnabled" title={t('Bật AI cục bộ')} desc={t('Tóm tắt và viết tiếp ghi chú bằng model chạy trên máy bạn (Ollama, LM Studio). Ghi chú không rời khỏi máy hoặc mạng nội bộ.')} />
      <fieldset className="set-sub" disabled={!s.aiEnabled}>
        <Row title={t('Địa chỉ máy chủ')} desc={t('Ollama: http://127.0.0.1:11434 · LM Studio: http://127.0.0.1:1234. Chỉ nhận máy này hoặc mạng nội bộ.')}>
          <input type="text" className="set-input" aria-label={t('Địa chỉ máy chủ')} spellCheck={false} value={s.aiUrl} onChange={(e) => setTheme({ aiUrl: e.target.value })} />
          <button type="button" disabled={busy} onClick={() => void check()}>{busy ? t('Đang kiểm tra…') : t('Kiểm tra kết nối')}</button>
        </Row>
        {status && <p className="set-note" role="status">{status}</p>}
        <Row title={t('Model')} desc={t('Chọn từ danh sách sau khi kiểm tra kết nối, hoặc gõ tên model.')}>
          <input type="text" className="set-input" list="ai-models" aria-label={t('Model')} spellCheck={false} value={s.aiModel} onChange={(e) => setTheme({ aiModel: e.target.value })} />
          <datalist id="ai-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
        </Row>
        <p className="set-note muted">{t('Chưa có model? Cài Ollama rồi tải một model nhỏ, ví dụ: ollama pull qwen2.5:3b. Chỉ cần mạng ở lần tải đó.')}</p>
      </fieldset>
    </Section>
  );
}

/** All app settings on one page. Every change applies at once and is remembered on this computer. */
export default function SettingsView() {
  const s = useTheme();
  const [testMsg, setTestMsg] = useState('');
  const test = async () => setTestMsg((await testNotification()) ? t('Đã gửi. Nếu không thấy, hãy bật thông báo cho DeckNote trong Cài đặt hệ thống.') : t('Hệ thống chưa cho phép DeckNote gửi thông báo.'));

  return (
    <section className="page settings" aria-labelledby="settings-h">
      <PageHeader
        id="settings-h" title={t('Cài đặt')}
        actions={<button type="button" className="btn-subtle" onClick={() => window.confirm(t('Đưa mọi cài đặt về mặc định?')) && resetTheme()}>{t('Đặt lại mặc định')}</button>}
      />

      <Section id="look" title={t('Giao diện')} icon="palette">
        <Row title={t('Chế độ màu')}><Seg k="mode" label={t('Chế độ màu')} opts={[['system', t('Hệ thống')], ['light', t('Sáng')], ['dark', t('Tối')]]} /></Row>
        <Row title={t('Màu chủ đạo')}>
          <div className="theme-swatches" role="group" aria-label={t('Màu chủ đạo')}>
            {ACCENTS.map((a) => (
              <button
                key={a.id} type="button" className={`theme-swatch${s.accent === a.id ? ' is-active' : ''}`} style={{ '--swatch': a.swatch } as React.CSSProperties}
                aria-label={t(a.label)} aria-pressed={s.accent === a.id} title={t(a.label)} onClick={() => setTheme({ accent: a.id })}
              />
            ))}
          </div>
        </Row>
        <Row title={t('Phong cách')} desc={t('Mặc định: thẻ bo tròn, đổ bóng nhẹ. Tối giản: phẳng, ít viền, nhiều khoảng trắng. Code / Dev: phông monospace, góc vuông, gọn như IDE.')}>
          <Seg k="uiStyle" label={t('Phong cách')} opts={[['default', t('Mặc định')], ['minimal', t('Tối giản')], ['dev', t('Code / Dev')]]} />
        </Row>
        <Row title={t('Kiểu thanh bên')}>
          <Seg k="sidebarStyle" label={t('Kiểu thanh bên')} opts={SIDEBAR_STYLES.map((x) => [x.id, t(x.label)])} />
        </Row>
        <Row title={t('Cỡ giao diện')}><Seg k="zoom" label={t('Cỡ giao diện')} opts={[['sm', t('Nhỏ')], ['md', t('Vừa')], ['lg', t('Lớn')]]} /></Row>
        <Row title={t('Mật độ')} desc={t('Gọn: hàng thấp hơn, thấy được nhiều việc hơn trên một màn hình.')}>
          <Seg k="density" label={t('Mật độ')} opts={[['comfortable', t('Thoáng')], ['compact', t('Gọn')]]} />
        </Row>
        <Row title={t('Phông chữ giao diện')}><Seg k="uiFont" label={t('Phông chữ giao diện')} opts={[['inter', t('Inter')], ['system', t('Hệ thống')], ['mono', t('Monospace')]]} /></Row>
        <Toggle k="icons" title={t('Hiện icon')} desc={t('Tắt để chỉ còn chữ ở thanh bên, nút bấm và tiêu đề. Nút chỉ có icon vẫn giữ icon.')} />
        <Toggle k="smoothFont" title={t('Làm mượt phông chữ')} desc={t('Khử răng cưa mỏng, chữ trông nhẹ và sắc hơn trên màn hình Retina.')} />
        <Row title={t('Hiệu ứng chuyển động')} desc={t('Tắt mọi animation và hiệu ứng chuyển cảnh. Theo hệ thống: tôn trọng tùy chọn Giảm chuyển động của máy.')}>
          <Seg k="motion" label={t('Hiệu ứng chuyển động')} opts={[['system', t('Theo hệ thống')], ['on', t('Bật')], ['off', t('Tắt')]]} />
        </Row>
      </Section>

      <Section id="notes" title={t('Ghi chú')} icon="file">
        <Row title={t('Phông chữ ghi chú')}><Seg k="noteFont" label={t('Phông chữ ghi chú')} opts={[['sans', t('Sans')], ['serif', t('Serif')], ['mono', t('Mono')]]} /></Row>
        <Row title={t('Độ rộng trang')}><Seg k="noteWidth" label={t('Độ rộng trang')} opts={[['normal', t('Vừa')], ['wide', t('Rộng')], ['full', t('Toàn màn hình')]]} /></Row>
      </Section>

      <Section id="lang" title={t('Ngôn ngữ')} icon="info">
        <Row title={t('Ngôn ngữ giao diện')} desc={t('Đổi ngay, không cần khởi động lại. Nội dung ghi chú của bạn không bị đổi.')}>
          <Seg k="lang" label={t('Ngôn ngữ giao diện')} opts={[['vi', t('Tiếng Việt')], ['en', t('English')]]} />
        </Row>
      </Section>

      <Section id="notify" title={t('Thông báo')} icon="bell">
        <Toggle k="remind" title={t('Nhắc hạn')} desc={t('Nhắc việc và ghi chú quá hạn hoặc sắp đến hạn, mỗi mục một lần mỗi ngày.')} />
        <fieldset className="set-sub" disabled={!s.remind}>
          <Row title={t('Nhắc trước')}><Seg k="remindAhead" label={t('Nhắc trước')} opts={[[0, t('Chỉ hôm nay')], [1, t('1 ngày')], [3, t('3 ngày')]]} /></Row>
          <Row title={t('Kiểm tra mỗi')}><Seg k="remindEveryMin" label={t('Kiểm tra mỗi')} opts={[[15, t('15 phút')], [30, t('30 phút')], [60, t('1 giờ')]]} /></Row>
          <Toggle k="osNotify" title={t('Thông báo hệ thống')} desc={t('Hiện banner của macOS / Windows, kể cả khi DeckNote đang ở nền.')} />
        </fieldset>
        <Toggle k="syncNotices" title={t('Báo khi file thay đổi trên ổ đĩa')} desc={t('Ví dụ khi đồng bộ bằng iCloud, Dropbox hay git.')} />
        <Row title={t('Thử thông báo hệ thống')}>
          <button type="button" onClick={() => void test()}><Icon name="bell" />{t('Gửi thử')}</button>
        </Row>
        {testMsg && <p className="set-note" role="status">{testMsg}</p>}
      </Section>

      <AiSettings />

      <Section id="start" title={t('Khởi động')} icon="home">
        <Toggle k="reopenLast" title={t('Mở lại workspace gần nhất')} desc={t('Tắt để luôn bắt đầu ở màn hình chọn workspace.')} />
      </Section>

      <Updates />

      <Section id="keys" title={t('Phím tắt')} icon="sliders">
        <dl className="set-keys">
          {SHORTCUTS.map(([k, l]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{t(l)}</dd></div>)}
        </dl>
      </Section>
    </section>
  );
}
