import type { Lang, Mode, Notice, Preset, Sample } from '../shared/types'

const vi = {
  modes: { auto: 'Tự động', fit: 'Vừa khung', fill: 'Phủ kín', stretch: 'Kéo giãn' } as Record<Mode, string>,
  modeHint: {
    auto: 'Phủ kín màn khi xoay ngang: bỏ viền đen, cắt nhẹ mép và kéo cao thêm chút. Phim màn rộng giữ đúng tỉ lệ.',
    fit: 'Hiện đủ từng góc màn iPhone, chấp nhận viền đen.',
    fill: 'Lấp hết màn hình, phần thừa ở mép bị cắt.',
    stretch: 'Lấp hết màn hình, hình bị méo.'
  } as Record<Mode, string>,
  quality: 'Chất lượng',
  presets: { auto: 'Tự động', smooth: 'Mượt', sharp: 'Nét', max: 'Tối đa', custom: 'Tự chỉnh' } as Record<Preset, string>,
  presetHint: { smooth: '1080p, 60 fps, ít trễ. Hợp chơi game', sharp: '4K, 30 fps. Hợp đọc, xem ảnh', max: '4K, 60 fps. Cần wifi khỏe', custom: '' },
  autoHint: (h: number, f: number) => `Đang xin ${h === 2160 ? '4K' : `${h}p`}, ${f} fps. Không theo kịp thì tự hạ`,
  no4k: 'Màn này không tới 4K',
  resolution: 'Độ phân giải', fps: 'Khung hình', lowLatency: 'Giảm trễ', lowLatencyHint: 'Hiện khung ngay khi nhận, tiếng có thể lệch chút',
  screen: 'Màn hình', output: 'Chế độ màn', keep: (m: string) => `Giữ nguyên (${m})`, primary: 'chính',
  outputHint: 'Chỉ đổi trong lúc chiếu toàn màn hình, xong tự trả lại',
  fullscreen: 'Toàn màn hình', onTop: 'Luôn nằm trên cùng', hud: 'Hiện số liệu trên hình', youtube: 'Nhận thẳng video YouTube',
  youtubeHint: 'Bấm nút AirPlay trong app YouTube để laptop tự tải video',
  name: 'Tên hiện trên iPhone', more: 'Tuỳ chọn khác',
  starting: 'Đang khởi động', waiting: 'Sẵn sàng, chờ iPhone', streaming: 'Đang chiếu', failed: 'Không chạy được',
  steps: ['Cho iPhone vào cùng wifi với máy này', 'Mở Trung tâm điều khiển, bấm Phản chiếu màn hình'],
  pick: (n: string) => `Chọn “${n}”`,
  tryIt: 'Phát thử lên màn', stopTry: 'Dừng phát thử', disconnect: 'Ngắt kết nối',
  samples: { video: 'Video', film: 'Phim', full: 'Game', portrait: 'Cầm dọc' } as Record<Sample, string>,
  sampleLabel: 'Xem trước với',
  covered: (p: number) => `Hình phủ ${p}% màn`,
  got: 'Nhận được', shown: 'Hiện lên màn', rate: 'Tốc độ', lost: 'Khung bị bỏ', perSec: 'mỗi giây',
  still: 'iPhone gửi ít khung khi màn đứng yên, nên fps thấp lúc đó là bình thường.',
  reconnectNeeded: 'Kết nối lại để dùng thông số mới. Sau đó bấm Phản chiếu màn hình lại trên iPhone.', reconnect: 'Kết nối lại',
  notices: {
    downgraded: 'Máy hoặc wifi không theo kịp, nên lần kết nối sau sẽ xin mức thấp hơn.',
    lost: 'Mất kết nối với iPhone. Kiểm tra wifi rồi chiếu lại.',
    'display-mode': 'Màn không nhận chế độ vừa chọn, đã giữ nguyên chế độ cũ.',
    'engine-missing': 'Thiếu phần nhận hình trong thư mục cài đặt. Cài lại app là được.',
    'engine-crash': 'Phần nhận hình bị tắt nhiều lần. Bấm Thử lại, nếu vẫn lỗi thì báo giúp kèm file nhật ký %APPDATA%\\KinMan\\kinman.log.'
  } as Record<Notice, string>,
  retry: 'Thử lại', close: 'Đóng',
  helpTitle: 'iPhone không thấy máy này?',
  help: ['Tắt VPN trên cả iPhone lẫn máy tính.', 'Hai máy phải chung một mạng. Wifi khách thường chặn các máy thấy nhau.', 'Nếu Windows hỏi về tường lửa, chọn cho phép.'],
  drm: 'Netflix và các app phim có bản quyền sẽ ra màn đen, do app đó chặn.',
  keys: 'Trên cửa sổ hình: F toàn màn hình, M đổi kiểu hình, S số liệu, Esc thu nhỏ',
  source: 'Mã nguồn', report: 'Báo lỗi'
}

const en: typeof vi = {
  modes: { auto: 'Auto', fit: 'Fit', fill: 'Fill', stretch: 'Stretch' },
  modeHint: {
    auto: 'Fills the screen in landscape by removing black bars, trimming the edges and stretching slightly. Widescreen films keep their shape.',
    fit: 'Shows every corner of the iPhone screen, black bars included.',
    fill: 'Covers the whole screen and trims the edges.',
    stretch: 'Covers the whole screen and distorts the picture.'
  },
  quality: 'Quality',
  presets: { auto: 'Auto', smooth: 'Smooth', sharp: 'Sharp', max: 'Maximum', custom: 'Custom' },
  presetHint: { smooth: '1080p, 60 fps, low delay. Good for games', sharp: '4K, 30 fps. Good for reading and photos', max: '4K, 60 fps. Needs strong wifi', custom: '' },
  autoHint: (h, f) => `Asking for ${h === 2160 ? '4K' : `${h}p`}, ${f} fps. Steps down if it can’t keep up`,
  no4k: 'This screen doesn’t reach 4K',
  resolution: 'Resolution', fps: 'Frame rate', lowLatency: 'Low delay', lowLatencyHint: 'Shows frames as they arrive; sound may drift slightly',
  screen: 'Screen', output: 'Display mode', keep: (m) => `Leave as is (${m})`, primary: 'main',
  outputHint: 'Changes only while showing full screen, then goes back',
  fullscreen: 'Full screen', onTop: 'Always on top', hud: 'Show stats over the picture', youtube: 'Receive YouTube videos directly',
  youtubeHint: 'Tap AirPlay in the YouTube app and this PC loads the video itself',
  name: 'Name shown on iPhone', more: 'More options',
  starting: 'Starting', waiting: 'Ready for your iPhone', streaming: 'Showing', failed: 'Not running',
  steps: ['Put the iPhone on the same wifi as this PC', 'Open Control Center and tap Screen Mirroring'],
  pick: (n) => `Choose “${n}”`,
  tryIt: 'Play a test on screen', stopTry: 'Stop the test', disconnect: 'Disconnect',
  samples: { video: 'Video', film: 'Film', full: 'Game', portrait: 'Upright' },
  sampleLabel: 'Preview with',
  covered: (p) => `Picture covers ${p}% of the screen`,
  got: 'Received', shown: 'Shown', rate: 'Data rate', lost: 'Dropped frames', perSec: 'per second',
  still: 'The iPhone sends few frames while nothing moves, so a low fps is normal then.',
  reconnectNeeded: 'Reconnect to use the new settings, then start Screen Mirroring again on the iPhone.', reconnect: 'Reconnect',
  notices: {
    downgraded: 'The PC or wifi couldn’t keep up, so the next connection will ask for less.',
    lost: 'Lost the iPhone. Check the wifi and mirror again.',
    'display-mode': 'The screen refused that mode, so it was left unchanged.',
    'engine-missing': 'The receiver is missing from the install folder. Reinstall the app to fix it.',
    'engine-crash': 'The receiver keeps stopping. Choose Try again; if it still fails, report it with the log file %APPDATA%\\KinMan\\kinman.log.'
  },
  retry: 'Try again', close: 'Close',
  helpTitle: 'iPhone can’t see this PC?',
  help: ['Turn off VPN on both the iPhone and the PC.', 'Both must be on one network. Guest wifi often hides devices from each other.', 'If Windows asks about the firewall, choose Allow.'],
  drm: 'Netflix and other protected film apps show a black picture. Those apps block mirroring.',
  keys: 'On the picture window: F full screen, M picture mode, S stats, Esc shrink',
  source: 'Source code', report: 'Report a problem'
}
export const text: Record<Lang, typeof vi> = { vi, en }
export type Text = typeof vi
