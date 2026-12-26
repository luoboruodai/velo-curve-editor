from __future__ import annotations

import errno
import os
from pathlib import Path
import queue
import subprocess
import sys
import threading
import webbrowser

from ae.installer.core import (
    BUNDLE_ID,
    VERSION,
    InstallError,
    installed_version,
    install_panel,
    list_backups,
    restore_backup,
    safe_destination,
    verify_backup,
    verify_payload,
)
from ae.installer.velo_installer import enable_debug_preference, resource_path

RELEASE_URL = f'https://github.com/luoboruodai/velo-curve-editor/releases/tag/v{VERSION}'

TEXT = {
    'zh': {
        'title': 'Velo 安装器', 'subtitle': 'After Effects 离线安装', 'language': 'English',
        'ready': '离线安装包已校验', 'install': '安装 Velo', 'restore': '恢复备份', 'browse': '选择…',
        'location': '安装位置', 'pathHelp': '安装到当前用户的 CEP extensions 目录，无需管理员权限。',
        'backup': '替换前完整备份旧面板（推荐）', 'debug': '允许本地未签名 CEP 面板（可选）',
        'debugHelp': '仅在 AE 阻止面板时启用。仅修改所选 CSXS 主版本的当前用户偏好。',
        'guide': '安装指南', 'open': '打开安装目录', 'release': 'Release 说明',
        'restart': '不会自动关闭 AE · 安装后请重新启动', 'working': '正在校验并写入，请稍候…',
        'success': '安装完成 · 请重新启动 AE', 'restored': '备份已恢复 · 请重新启动 AE',
        'close': '关闭', 'helpTitle': 'Velo 安装与使用指南', 'chooseBackup': '选择要恢复的备份',
        'noBackup': '此安装目录还没有可用的 Velo 备份。', 'confirmRestore': '恢复此备份？当前面板会先完整备份。',
        'notReady': '安装目录不存在，请先安装。', 'busyClose': '请等待当前文件操作完成。',
        'backupAt': '完整备份保存在：', 'settings': '保留本机设置与预设 · 失败自动回滚',
        'installed': '已安装版本', 'notInstalled': '尚未安装 Velo', 'payloadBad': '安装包未通过校验',
        'block_payload': '无法安装：安装包校验失败，请重新下载',
        'block_path': '无法安装：请先选择安装目录',
        'block_permission': '无法安装：此目录没有写入权限',
        'block_blocked': '无法安装：安装位置被文件或链接占用',
        'errPermission': '没有写入权限 · 请选择其他目录',
        'errBlocked': '安装位置被占用 · 请选择其他目录',
        'errPayload': '安装包已损坏 · 请重新下载安装器',
        'errWrite': '写入失败，已自动回滚 · 可以重试',
        'errBackup': '所选备份不可用 · 请另选一个',
        'errGeneric': '操作未完成 · 可以重试',
        'untouched': '当前面板与设置均未改动。',
        'tryAgain': '重试', 'chooseFolder': '选择其他目录',
        'details': '详情', 'detailsTitle': '错误详情',
    },
    'en': {
        'title': 'Velo Installer', 'subtitle': 'Offline installation for After Effects', 'language': '中文',
        'ready': 'Offline payload verified', 'install': 'Install Velo', 'restore': 'Restore backup', 'browse': 'Browse…',
        'location': 'Install location', 'pathHelp': 'Install into your user CEP extensions directory. No administrator access needed.',
        'backup': 'Back up the previous panel before replacing it (recommended)', 'debug': 'Allow unsigned local CEP panels (optional)',
        'debugHelp': 'Use only if AE blocks the panel. Changes only the selected CSXS major version for this user.',
        'guide': 'Installation guide', 'open': 'Open install folder', 'release': 'Release notes',
        'restart': 'AE is never closed automatically · Restart after installation', 'working': 'Verifying files and installing…',
        'success': 'Installed · Restart After Effects', 'restored': 'Backup restored · Restart After Effects',
        'close': 'Close', 'helpTitle': 'Velo installation and usage guide', 'chooseBackup': 'Choose a backup to restore',
        'noBackup': 'No usable Velo backups were found in this install directory.', 'confirmRestore': 'Restore this backup? The current panel will be backed up first.',
        'notReady': 'The install directory does not exist yet. Install Velo first.', 'busyClose': 'Please wait for the current file operation to finish.',
        'backupAt': 'Full backup saved at:', 'settings': 'Local settings and presets preserved · Automatic rollback on failure',
        'installed': 'Installed', 'notInstalled': 'Velo is not installed yet', 'payloadBad': 'Payload failed verification',
        'block_payload': 'Unavailable: payload failed verification — download again',
        'block_path': 'Unavailable: choose an install folder first',
        'block_permission': 'Unavailable: no write permission for this folder',
        'block_blocked': 'Unavailable: a file or link is in the way',
        'errPermission': 'No write permission · Choose another folder',
        'errBlocked': 'Install path is blocked · Choose another folder',
        'errPayload': 'Installer payload is damaged · Download it again',
        'errWrite': "Couldn't write files · Rolled back, try again",
        'errBackup': "That backup can't be used · Choose another",
        'errGeneric': "Couldn't finish · Try again",
        'untouched': 'Your current panel and settings are untouched.',
        'tryAgain': 'Try again', 'chooseFolder': 'Choose another folder',
        'details': 'Details', 'detailsTitle': 'Error details',
    },
}
BG = '#202224'
CARD = '#2c2e31'
FIELD = '#3a3d41'
TEXT_COLOR = '#f0f0ec'
MUTED = '#b6bbc1'
ACCENT = '#f2b35d'
GREEN = '#72c99a'
RED = '#ef8178'

LINK_LABELS = {'retry': 'tryAgain', 'browse': 'chooseFolder', 'restore': 'chooseBackup'}
PAYLOAD_MARKERS = ('payload', 'manifest', 'checksum', 'bundled', 'debug')
PATH_MARKERS = ('link', 'destination', 'installation path', 'backup')


def backup_detail(backup: Path, language: str) -> str:
    path = Path(backup)
    return f'{TEXT[language]["backupAt"]} {path.parent.name}/{path.name}'


def format_percent(value: float | int) -> str:
    return f'{max(0, min(100, int(value))):3d}%'


def _nearest_existing(path: Path) -> Path | None:
    current = path
    while True:
        if current.exists() or current.is_symlink():
            return current
        if current.parent == current:
            return None
        current = current.parent


def install_blocker(payload_ok: bool, target_text: str) -> str | None:
    if not payload_ok:
        return 'payload'
    raw = str(target_text or '').strip()
    if not raw:
        return 'path'
    target = Path(raw).expanduser()
    try:
        safe_destination(target)
    except (InstallError, OSError):
        return 'blocked'
    probe = target if (target.exists() or target.is_symlink()) else _nearest_existing(target.parent)
    if probe is None:
        return 'permission'
    if probe.is_symlink() or not probe.is_dir():
        return 'blocked'
    if not os.access(probe, os.W_OK | os.X_OK):
        return 'permission'
    return None


def describe_error(error: BaseException, language: str, action: str = 'install') -> dict:
    text = TEXT[language]
    raw = str(error) or error.__class__.__name__
    lowered = raw.lower()
    if isinstance(error, PermissionError) or (isinstance(error, OSError) and error.errno in {errno.EACCES, errno.EPERM, errno.EROFS}):
        return {'title': text['errPermission'], 'detail': text['untouched'], 'next': 'browse', 'raw': raw}
    if isinstance(error, InstallError):
        if action == 'restore' and 'backup' in lowered:
            return {'title': text['errBackup'], 'detail': text['untouched'], 'next': 'restore', 'raw': raw}
        if any(marker in lowered for marker in PAYLOAD_MARKERS):
            return {'title': text['errPayload'], 'detail': text['untouched'], 'next': None, 'raw': raw}
        if any(marker in lowered for marker in PATH_MARKERS):
            return {'title': text['errBlocked'], 'detail': text['untouched'], 'next': 'browse', 'raw': raw}
        return {'title': text['errGeneric'], 'detail': text['untouched'], 'next': 'retry', 'raw': raw}
    if isinstance(error, OSError):
        return {'title': text['errWrite'], 'detail': text['untouched'], 'next': 'retry', 'raw': raw}
    return {'title': text['errGeneric'], 'detail': text['untouched'], 'next': 'retry', 'raw': raw}


class InstallerApp:
    def __init__(self, payload: Path, root: Path, backup: bool = True):
        import tkinter as tk
        from tkinter import ttk

        self.tk = tk
        self.ttk = ttk
        self.root = tk.Tk()
        self.root.title('Velo Installer')
        self.root.geometry('620x740')
        self.root.minsize(560, 640)
        self.root.configure(bg=BG)
        self.payload = Path(payload)
        self.target = Path(root).expanduser()
        self.backup = tk.BooleanVar(value=backup)
        self.debug = tk.BooleanVar(value=False)
        self.csxs = tk.StringVar(value='7')
        self.language = 'zh'
        self.target_text = tk.StringVar(value=str(self.target))
        self.status_text = tk.StringVar()
        self.detail_text = tk.StringVar(value=' ')
        self.percent = tk.DoubleVar(value=0)
        self.percent_text = tk.StringVar(value=format_percent(0))
        self.busy = False
        self.last_action = 'install'
        self.last_result = None
        self.last_error = None
        self.last_error_raw = ''
        self.next_action = None
        self.events = queue.Queue()
        self.restore_path = None
        self.widgets = []
        self.action_controls = []
        self._payload_error = None
        try:
            verify_payload(self.payload)
        except (InstallError, OSError, ValueError) as error:
            self._payload_error = error
        self._style()
        self._build()
        self._refresh_text()
        self.target_text.trace_add('write', self._on_target_change)
        self._refresh_status()
        self.root.protocol('WM_DELETE_WINDOW', self._close)
        self.icon = None
        icon = resource_path('assets/icon32.png')
        try:
            if icon.is_file():
                self.icon = tk.PhotoImage(file=str(icon))
        except tk.TclError:
            icon = resource_path('assets/icon32.ppm')
            if icon.is_file():
                self.icon = tk.PhotoImage(file=str(icon))
        if self.icon:
            self.root.iconphoto(True, self.icon)
        self.root.update_idletasks()

    @property
    def _payload_ok(self) -> bool:
        return self._payload_error is None

    def _style(self):
        from tkinter import font
        style = self.ttk.Style(self.root)
        if 'clam' in style.theme_names():
            style.theme_use('clam')
        # Pick a family that natively covers both Latin and Simplified Chinese so
        # zh/en share identical line metrics. Segoe UI has no CJK glyphs: falling
        # back per-run makes Chinese rows taller and the window jump on toggle.
        if sys.platform == 'darwin':
            candidates = ('PingFang SC', 'Helvetica Neue')
        elif sys.platform == 'win32':
            candidates = ('Microsoft YaHei UI', 'Microsoft YaHei', 'Segoe UI')
        else:
            candidates = ('Noto Sans CJK SC', 'DejaVu Sans', 'Segoe UI')
        available = set(font.families(self.root))
        family = next((name for name in candidates if name in available), 'TkDefaultFont')
        self.family = family
        style.configure('TFrame', background=BG)
        style.configure('Card.TFrame', background=CARD)
        style.configure('TLabel', background=BG, foreground=TEXT_COLOR, font=(family, 11))
        style.configure('Card.TLabel', background=CARD, foreground=TEXT_COLOR, font=(family, 11))
        style.configure('Muted.Card.TLabel', background=CARD, foreground=MUTED, font=(family, 10))
        style.configure('Title.TLabel', background=BG, foreground=TEXT_COLOR, font=(family, 27, 'bold'))
        style.configure('Subtitle.TLabel', background=BG, foreground=MUTED, font=(family, 11))
        style.configure('Error.TLabel', background=BG, foreground=RED, font=(family, 11))
        style.configure('Hint.TLabel', background=BG, foreground=MUTED, font=(family, 10))
        style.configure('Warn.TLabel', background=BG, foreground=ACCENT, font=(family, 10))
        style.configure('Percent.TLabel', background=BG, foreground=MUTED, font='TkFixedFont')
        style.configure('CardTitle.TLabel', background=CARD, foreground=TEXT_COLOR, font=(family, 14, 'bold'))
        style.configure('TButton', background=FIELD, foreground=TEXT_COLOR, borderwidth=0, padding=(13, 9), font=(family, 10), focusthickness=2, focuscolor=ACCENT)
        style.map('TButton', background=[('active', '#50545a'), ('disabled', FIELD)], foreground=[('disabled', '#858b92')])
        style.configure('Accent.TButton', background=ACCENT, foreground='#29251d', padding=(16, 12), font=(family, 12, 'bold'))
        style.map('Accent.TButton', background=[('active', '#ffc778'), ('disabled', '#776b56')], foreground=[('disabled', '#d0c8b9')])
        style.configure('TCheckbutton', background=CARD, foreground=TEXT_COLOR, focuscolor=ACCENT)
        style.map('TCheckbutton', background=[('active', CARD)], foreground=[('active', TEXT_COLOR)])
        style.configure('TEntry', fieldbackground=FIELD, foreground=TEXT_COLOR, insertcolor=TEXT_COLOR, borderwidth=0, padding=9)
        style.configure('Horizontal.TProgressbar', background=ACCENT, troughcolor=FIELD, borderwidth=0)
        style.configure('TCombobox', fieldbackground=FIELD, background=FIELD, foreground=TEXT_COLOR, arrowcolor=TEXT_COLOR, borderwidth=0, padding=5)
        style.configure('Vertical.TScrollbar', background=FIELD, troughcolor=BG, borderwidth=0, arrowcolor=MUTED)

    def _text(self, key: str) -> str:
        return TEXT[self.language][key]

    def _register(self, widget, key: str):
        self.widgets.append((widget, key))
        return widget

    def _help_label(self, parent):
        # Reserve two lines so zh (1 line) and en (2 lines at Windows 96 DPI)
        # keep the same height and the window never jumps on language toggle.
        return self.tk.Label(
            parent, bg=CARD, fg=MUTED, font=(self.family, 10),
            wraplength=510, justify='left', anchor='w', height=2,
            bd=0, highlightthickness=0,
        )

    def _link(self, parent, command, color: str):
        label = self.tk.Label(parent, text=' ', bg=BG, fg=color, font=(self.family, 10, 'underline'), cursor='hand2', bd=0, highlightthickness=0)
        label.bind('<Button-1>', lambda _event: command())
        label.bind('<Enter>', lambda _event: label.configure(fg=TEXT_COLOR))
        label.bind('<Leave>', lambda _event: label.configure(fg=color))
        return label

    def _build(self):
        self.root.columnconfigure(0, weight=1)
        self.root.rowconfigure(0, weight=1)
        self.viewport = self.tk.Canvas(self.root, bg=BG, highlightthickness=0)
        self.scrollbar = self.ttk.Scrollbar(self.root, orient='vertical', command=self.viewport.yview)
        self.viewport.configure(yscrollcommand=self.scrollbar.set)
        self.viewport.grid(row=0, column=0, sticky='nsew')
        self.scrollbar.grid(row=0, column=1, sticky='ns')
        self.scrollbar.grid_remove()
        outer = self.ttk.Frame(self.viewport, padding=20)
        self.outer = outer
        self.outer_window = self.viewport.create_window((0, 0), window=outer, anchor='nw')
        outer.bind('<Configure>', lambda event: self._update_scroll_region())
        self.viewport.bind('<Configure>', lambda event: self.viewport.itemconfigure(self.outer_window, width=event.width))
        self.root.bind('<MouseWheel>', self._mouse_wheel)
        outer.columnconfigure(0, weight=1)

        header = self.ttk.Frame(outer)
        header.grid(row=0, column=0, sticky='ew', pady=(0, 14))
        header.columnconfigure(1, weight=1)
        brand = self.tk.Canvas(header, width=58, height=58, bg=BG, highlightthickness=0)
        brand.grid(row=0, column=0, rowspan=2, padx=(0, 14))
        points = []
        for i in range(33):
            t = i / 32
            x = 7 + 43 * t
            y = 46 - 36 * (3 * (1 - t) * t * t + t * t * t)
            points.extend((x, y))
        brand.create_line(*points, fill=ACCENT, width=3, smooth=True)
        brand.create_oval(4, 43, 10, 49, fill=TEXT_COLOR, outline='')
        brand.create_oval(47, 4, 53, 10, fill=TEXT_COLOR, outline='')
        brand.create_oval(43, 44, 53, 54, fill=GREEN, outline='')
        self.ttk.Label(header, text='Velo', style='Title.TLabel').grid(row=0, column=1, sticky='w')
        self.ttk.Label(header, text=f'AE {VERSION} · OFFLINE', style='Subtitle.TLabel').grid(row=1, column=1, sticky='w')
        self.language_button = self.ttk.Button(header, command=self._toggle_language, width=9)
        self.language_button.grid(row=0, column=2, rowspan=2, sticky='e')
        self.action_controls.append(self.language_button)

        card = self.ttk.Frame(outer, style='Card.TFrame', padding=12)
        card.grid(row=1, column=0, sticky='ew', pady=(0, 10))
        card.columnconfigure(0, weight=1)
        self.ttk.Label(card, text='After Effects', style='CardTitle.TLabel').grid(row=0, column=0, sticky='w')
        self.ttk.Label(card, text=f'Velo AE v{VERSION}', style='Card.TLabel').grid(row=1, column=0, sticky='w', pady=(7, 0))
        self.installed_label = self.ttk.Label(card, style='Muted.Card.TLabel')
        self.installed_label.grid(row=2, column=0, sticky='w', pady=(5, 0))

        location = self.ttk.Frame(outer, style='Card.TFrame', padding=12)
        location.grid(row=2, column=0, sticky='ew', pady=(0, 10))
        location.columnconfigure(0, weight=1)
        self._register(self.ttk.Label(location, style='Card.TLabel'), 'location').grid(row=0, column=0, sticky='w')
        self.path_entry = self.ttk.Entry(location, textvariable=self.target_text)
        self.path_entry.grid(row=1, column=0, sticky='ew', pady=(9, 0), padx=(0, 8))
        self.browse_button = self._register(self.ttk.Button(location, command=self._browse), 'browse')
        self.browse_button.grid(row=1, column=1, pady=(9, 0))
        self._register(self._help_label(location), 'pathHelp').grid(row=2, column=0, columnspan=2, sticky='w', pady=(8, 0))
        self.action_controls.extend([self.path_entry, self.browse_button])

        options = self.ttk.Frame(outer, style='Card.TFrame', padding=12)
        options.grid(row=3, column=0, sticky='ew', pady=(0, 10))
        options.columnconfigure(0, weight=1)
        self.backup_check = self._register(self.ttk.Checkbutton(options, variable=self.backup), 'backup')
        self.backup_check.grid(row=0, column=0, columnspan=2, sticky='w')
        self.debug_check = self._register(self.ttk.Checkbutton(options, variable=self.debug, command=self._debug_state), 'debug')
        self.debug_check.grid(row=1, column=0, sticky='w', pady=(8, 0))
        self.csxs_select = self.ttk.Combobox(options, textvariable=self.csxs, values=['7', '8', '9', '10', '11', '12'], state='disabled', width=4)
        self.csxs_select.grid(row=1, column=1, sticky='e', pady=(8, 0))
        self._register(self._help_label(options), 'debugHelp').grid(row=2, column=0, columnspan=2, sticky='w', pady=(7, 0))
        self.action_controls.extend([self.backup_check, self.debug_check, self.csxs_select])

        actions = self.ttk.Frame(outer)
        actions.grid(row=4, column=0, sticky='ew', pady=(2, 8))
        actions.columnconfigure(0, weight=1)
        self.install_button = self._register(self.ttk.Button(actions, command=self._install, style='Accent.TButton'), 'install')
        self.install_button.grid(row=0, column=0, columnspan=2, sticky='ew')
        self.install_hint = self.ttk.Label(actions, style='Hint.TLabel', anchor='w')
        self.install_hint.grid(row=1, column=0, columnspan=2, sticky='ew', pady=(6, 0))
        self.restore_button = self._register(self.ttk.Button(actions, command=self._restore), 'restore')
        self.restore_button.grid(row=2, column=0, sticky='ew', pady=(10, 0))
        self.guide_button = self._register(self.ttk.Button(actions, command=self._guide), 'guide')
        self.guide_button.grid(row=2, column=1, sticky='ew', pady=(10, 0))
        self.action_controls.extend([self.install_button, self.restore_button, self.guide_button])

        status = self.ttk.Frame(outer)
        status.grid(row=5, column=0, sticky='ew')
        status.columnconfigure(1, weight=1)
        self.status_dot = self.tk.Canvas(status, width=12, height=12, bg=BG, highlightthickness=0)
        self.status_dot.grid(row=0, column=0, sticky='w', padx=(0, 8))
        self.status_label = self.ttk.Label(status, textvariable=self.status_text, style='Subtitle.TLabel', anchor='w')
        self.status_label.grid(row=0, column=1, sticky='w')
        self.percent_label = self.ttk.Label(status, textvariable=self.percent_text, style='Percent.TLabel', width=4, anchor='e')
        self.percent_label.grid(row=0, column=2, sticky='e', padx=(8, 0))
        self.progress = self.ttk.Progressbar(outer, mode='determinate', maximum=100, variable=self.percent)
        self.progress.grid(row=6, column=0, sticky='ew', pady=(8, 0))

        detail = self.ttk.Frame(outer)
        detail.grid(row=7, column=0, sticky='ew', pady=(7, 0))
        detail.columnconfigure(0, weight=1)
        self.detail_label = self.ttk.Label(detail, textvariable=self.detail_text, style='Subtitle.TLabel', anchor='w')
        self.detail_label.grid(row=0, column=0, sticky='w')
        self.details_link = self._link(detail, self._show_details, MUTED)
        self.details_link.grid(row=0, column=2, sticky='e', padx=(12, 0))
        self.action_link = self._link(detail, self._recover, ACCENT)
        self.action_link.grid(row=0, column=1, sticky='e', padx=(12, 0))

        footer = self.ttk.Frame(outer)
        footer.grid(row=8, column=0, sticky='ew', pady=(8, 0))
        footer.columnconfigure(0, weight=1)
        self._register(self.ttk.Label(footer, style='Subtitle.TLabel'), 'restart').grid(row=0, column=0, sticky='w')
        self.open_button = self._register(self.ttk.Button(footer, command=self._open_directory), 'open')
        self.open_button.grid(row=1, column=0, sticky='w', pady=(10, 0))
        self.release_button = self._register(self.ttk.Button(footer, command=lambda: webbrowser.open(RELEASE_URL)), 'release')
        self.release_button.grid(row=1, column=1, sticky='e', pady=(10, 0))

    def _update_scroll_region(self):
        bounds = self.viewport.bbox('all')
        if not bounds:
            return
        self.viewport.configure(scrollregion=bounds)
        if bounds[3] > self.viewport.winfo_height():
            self.scrollbar.grid()
        else:
            self.scrollbar.grid_remove()

    def _fit_height(self):
        self.root.update_idletasks()
        required = self.outer.winfo_reqheight()
        available = max(640, self.root.winfo_screenheight() - 96)
        height = max(640, min(required, available))
        width = max(560, self.root.winfo_width())
        self.root.geometry(f'{width}x{height}')
        self.root.update_idletasks()
        self._update_scroll_region()

    def _mouse_wheel(self, event):
        if self.scrollbar.winfo_ismapped():
            self.viewport.yview_scroll(-1 if event.delta > 0 else 1, 'units')
            return 'break'
        return None

    def _refresh_text(self):
        self.root.title(self._text('title'))
        self.language_button.configure(text=self._text('language'))
        for widget, key in self.widgets:
            widget.configure(text=self._text(key))
        self._fit_height()

    def _current_target(self) -> Path:
        raw = self.target_text.get().strip()
        return Path(raw).expanduser() if raw else self.target

    def _refresh_install_state(self):
        self.target = self._current_target()
        blocker = install_blocker(self._payload_ok, self.target_text.get())
        if blocker or self.busy:
            self.install_button.state(['disabled'])
        else:
            self.install_button.state(['!disabled'])
        if blocker:
            self.install_hint.configure(text=self._text(f'block_{blocker}'), style='Warn.TLabel')
        else:
            self.install_hint.configure(text=self._text('settings'), style='Hint.TLabel')
        if not self._payload_ok:
            self.installed_label.configure(text=self._text('payloadBad'))
            return
        version = installed_version(self.target / BUNDLE_ID)
        self.installed_label.configure(text=f'{self._text("installed")} v{version}' if version else self._text('notInstalled'))

    def _refresh_status(self):
        self._refresh_install_state()
        if self.busy:
            return
        if self.last_error is not None:
            self._render_error(self.last_error)
        elif self.last_result is not None:
            key = 'success' if self.last_result['action'] == 'install' else 'restored'
            self._set_status(self._text(key), GREEN)
            backup = self.last_result.get('backup')
            self.detail_text.set(backup_detail(backup, self.language) if backup else ' ')
            self._set_links(None)
        elif self._payload_ok:
            self._set_status(self._text('ready'), GREEN)
            self.detail_text.set(' ')
            self._set_links(None)
        else:
            self._render_error(self._payload_error)
        self._fit_height()

    def _set_status(self, text: str, color: str, error: bool = False):
        self.status_text.set(text)
        self.status_label.configure(style='Error.TLabel' if error else 'Subtitle.TLabel')
        self.status_dot.delete('all')
        self.status_dot.create_oval(1, 1, 11, 11, fill=color, outline='')

    def _set_progress(self, value: float | int):
        clamped = max(0, min(100, int(value)))
        self.percent.set(clamped)
        self.percent_text.set(format_percent(clamped))

    def _set_links(self, next_action: str | None):
        self.next_action = next_action
        key = LINK_LABELS.get(next_action)
        self.action_link.configure(text=self._text(key) if key else ' ')
        self.details_link.configure(text=self._text('details') if self.last_error is not None else ' ')

    def _render_error(self, error: BaseException):
        info = describe_error(error, self.language, self.last_action)
        self.last_error_raw = info['raw']
        self._set_status(info['title'], RED, error=True)
        self.detail_text.set(info['detail'])
        self._set_links(info['next'])

    def _on_target_change(self, *_args):
        if self.busy:
            return
        self.last_error = None
        self._refresh_status()

    def _toggle_language(self):
        self.language = 'en' if self.language == 'zh' else 'zh'
        self._refresh_text()
        self._refresh_status()

    def _debug_state(self):
        self.csxs_select.configure(state='readonly' if self.debug.get() and not self.busy else 'disabled')

    def _browse(self):
        from tkinter import filedialog
        selected = filedialog.askdirectory(initialdir=self.target_text.get(), title=self._text('location'), parent=self.root)
        if selected:
            self.target_text.set(selected)

    def _install(self):
        self._run('install')

    def _recover(self):
        if self.busy or self.last_error is None:
            return
        if self.next_action == 'browse':
            self._browse()
        elif self.next_action == 'restore':
            self._restore()
        elif self.next_action == 'retry':
            self._run(self.last_action)

    def _show_details(self):
        if not self.last_error_raw:
            return
        window = self.tk.Toplevel(self.root)
        window.title(self._text('detailsTitle'))
        window.geometry('560x240')
        window.configure(bg=BG)
        text = self.tk.Text(window, wrap='word', bg=CARD, fg=TEXT_COLOR, insertbackground=TEXT_COLOR, relief='flat', padx=18, pady=16, font=('TkFixedFont', 10))
        text.pack(fill='both', expand=True, padx=14, pady=(14, 8))
        text.insert('1.0', self.last_error_raw)
        text.configure(state='disabled')
        self.ttk.Button(window, text=self._text('close'), command=window.destroy).pack(pady=(0, 14))

    def _restore(self):
        from tkinter import filedialog, messagebox
        self.target = self._current_target()
        backups = list_backups(self.target)
        if not backups:
            messagebox.showinfo(self._text('restore'), self._text('noBackup'), parent=self.root)
            return
        selected = filedialog.askdirectory(initialdir=str(self.target / 'Velo-backup'), title=self._text('chooseBackup'), parent=self.root)
        if not selected:
            return
        try:
            verify_backup(self.target, Path(selected))
        except (InstallError, OSError, ValueError) as error:
            self.last_action = 'restore'
            self.last_error = error
            self._render_error(error)
            self._fit_height()
            return
        if messagebox.askyesno(self._text('restore'), self._text('confirmRestore'), parent=self.root):
            self.restore_path = Path(selected)
            self._run('restore')

    def _run(self, action: str):
        if self.busy:
            return
        self.last_action = action
        try:
            if not self.target_text.get().strip():
                raise InstallError(self._text('block_path'))
            self.target = self._current_target()
            verify_payload(self.payload)
            self._payload_error = None
        except (InstallError, OSError, ValueError) as error:
            self.last_error = error
            self._render_error(error)
            self._refresh_install_state()
            self._fit_height()
            return
        self.busy = True
        self.last_error = None
        self.last_result = None
        for control in self.action_controls:
            control.state(['disabled'])
        self._set_status(self._text('working'), ACCENT)
        self.detail_text.set(' ')
        self._set_links(None)
        self._set_progress(5)
        self._refresh_install_state()
        self._fit_height()

        def worker():
            def report(percent: int) -> None:
                self.events.put(('progress', percent))

            try:
                if action == 'install':
                    result = install_panel(self.payload, self.target, self.backup.get(), progress=report)
                    if self.debug.get():
                        enable_debug_preference(self.csxs.get())
                        result['debugCsxs'] = self.csxs.get()
                else:
                    result = restore_backup(self.target, self.restore_path, self.backup.get(), progress=report)
                self.events.put(('success', result))
            except Exception as error:
                self.events.put(('error', error))

        threading.Thread(target=worker, daemon=True).start()
        self.root.after(80, self._poll)

    def _poll(self):
        finished = None
        while True:
            try:
                kind, value = self.events.get_nowait()
            except queue.Empty:
                break
            if kind == 'progress':
                self._set_progress(value)
            else:
                finished = (kind, value)
        if finished is None:
            self.root.after(80, self._poll)
            return
        kind, value = finished
        self.busy = False
        for control in self.action_controls:
            control.state(['!disabled'])
        self._debug_state()
        if kind == 'success':
            self.last_result = value
            self.last_error = None
            self._set_progress(100)
            self._refresh_status()
        else:
            self.last_error = value
            self._render_error(value)
            self._refresh_install_state()
            self._fit_height()

    def _open_directory(self):
        self.target = self._current_target()
        if not self.target.is_dir():
            self._set_status(self._text('notReady'), ACCENT)
            return
        if sys.platform == 'darwin':
            subprocess.Popen(['open', str(self.target)])
        elif os.name == 'nt':
            os.startfile(self.target)
        else:
            subprocess.Popen(['xdg-open', str(self.target)])

    def _guide(self):
        window = self.tk.Toplevel(self.root)
        window.title(self._text('helpTitle'))
        window.geometry('700x600')
        window.configure(bg=BG)
        text = self.tk.Text(window, wrap='word', bg=CARD, fg=TEXT_COLOR, insertbackground=TEXT_COLOR, relief='flat', padx=22, pady=20, font=('TkTextFont', 11), spacing3=6)
        text.pack(fill='both', expand=True, padx=14, pady=(14, 8))
        guide = self.payload / 'guides' / ('README.md' if self.language == 'zh' else 'README.en.md')
        text.insert('1.0', guide.read_text(encoding='utf-8'))
        text.configure(state='disabled')
        self.ttk.Button(window, text=self._text('close'), command=window.destroy).pack(pady=(0, 14))

    def _close(self):
        if self.busy:
            self._set_status(self._text('busyClose'), ACCENT)
        else:
            self.root.destroy()

    def run(self):
        self.root.mainloop()


def launch(payload: Path, root: Path, backup: bool = True):
    InstallerApp(payload, root, backup).run()


def show_error(message: str):
    import tkinter as tk
    from tkinter import messagebox
    info = describe_error(InstallError(message), 'en')
    root = tk.Tk()
    root.withdraw()
    messagebox.showerror('Velo Installer', f"{info['title']}\n\n{info['detail']}", parent=root)
    root.destroy()
