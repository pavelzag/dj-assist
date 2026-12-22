'use client';

import { useEffect } from 'react';
import type { PlatformAdapter } from './platform';
import { matchesGenreFilter, matchesKeyFilter, matchesTrackSearchQuery } from '@/lib/track-search';
import { appFlavor as resolveAppFlavor } from '@/lib/app-flavor';
import { bpmCompatibility, compatibleKeys, keyCompatibility, toCamelot } from '@/lib/camelot';
import { GENRE_FAMILIES, KNOWN_GENRES, defaultGenreColor, setGenreColorOverrides } from '@/lib/genres';
import { GENRE_DISPLAY_MODES, applyGenreRowStyle, genreColorStyle, genreFilterParts, genrePillMarkup, parseGenreDisplayMode, trackGenreInfo, trackGenreLabel, type GenreDisplayMode, applySeamNeighbours } from './features/genre-ui';
import { flowBpm, flowKey, mountSetFlowChart, pickBridgeTrack, summarizeFlow, transitionBadgeMarkup } from './features/set-flow';
import { closeCamelotWheel, isCamelotWheelOpen, openCamelotWheel } from './features/camelot-wheel';
import { closeContextMenu, isContextMenuOpen, openContextMenu, type MenuItem } from './features/context-menu';
import { applyTheme, parseThemePreference, type ThemePreference } from './features/theme';
import { describeFilter, isEmptyFilter, loadSavedFilters, newFilterId, storeSavedFilters, type SavedFilter } from './features/saved-filters';
import { currentPreviewTrackId, onPreviewChange, stopPreview, togglePreview } from './features/quick-preview';

export default function ClientInit({ adapter }: { adapter: PlatformAdapter }) {
  useEffect(() => {
    const appFlavor = resolveAppFlavor();
    const isDebugFlavor = appFlavor === 'debug';
    const isProdFlavor = appFlavor !== 'debug';
    const hasProFeatures = appFlavor !== 'free-prod';
    const googleAuthUiEnabled = hasProFeatures;
    const shouldShowSpotifyArtFallbackHint = isDebugFlavor;
    type ScanSummary = {
      scanned: number;
      analyzed: number;
      skipped: number;
      errors: number;
    };
    type ScanSourceMode = 'local' | 'google_drive' | CloudImportProvider;
    type GoogleDriveImportStage = 'idle' | 'discovering' | 'importing' | 'enriching' | 'syncing' | 'complete' | 'error';
    type CloudImportProvider = 'dropbox';
    type CloudImportStage = 'idle' | 'discovering' | 'importing' | 'enriching' | 'syncing' | 'complete' | 'error';
    type ArtworkAnalysisState = 'idle' | 'running' | 'success' | 'error';
    type SyncFolderTarget = {
      kind: 'local' | 'google_drive' | 'dropbox';
      folderId?: string | null;
      folderName?: string | null;
      directory?: string | null;
    };

    // ── DOM refs ──────────────────────────────────────────────────────────────
    const listEl = document.getElementById('track-list') as HTMLElement;
    const detailEl = document.getElementById('detail') as HTMLElement;
    const searchEl = document.getElementById('search') as HTMLInputElement;
    const bpmMinEl = document.getElementById('bpm-min') as HTMLInputElement;
    const bpmMaxEl = document.getElementById('bpm-max') as HTMLInputElement;
    const keyFilterEl = document.getElementById('key-filter') as HTMLInputElement;
    const showOnlyNoBpmEl = document.getElementById('show-only-no-bpm') as HTMLInputElement | null;
    const showPendingGoogleDriveImportsEl = document.getElementById('show-pending-google-drive-imports') as HTMLInputElement | null;
    let hideDuplicateCopiesEl = document.getElementById('hide-duplicate-copies') as HTMLInputElement | null;
    const hideUnknownArtistsEl = document.getElementById('hide-unknown-artists') as HTMLInputElement;
    const hiddenCountBadge = document.getElementById('hidden-count-badge') as HTMLElement | null;
    const desktopStatusBadge = document.getElementById('desktop-status-badge') as HTMLElement;
    const browseScopeEl = document.getElementById('browse-scope') as HTMLElement;
    const bulkToolbarEl = document.getElementById('bulk-toolbar') as HTMLElement;
    const sortsEl = document.getElementById('sorts') as HTMLElement;
    const listDensityEl = document.getElementById('list-density') as HTMLSelectElement | null;
    const quickFilterBarEl = document.getElementById('quick-filter-bar') as HTMLElement | null;
    const quickFilterNewBtn = document.getElementById('quick-filter-new') as HTMLButtonElement | null;
    const syncFoldersBtn = document.getElementById('sync-folders-btn') as HTMLButtonElement | null;
    const scanDirectoryEl = document.getElementById('scan-directory') as HTMLInputElement;
    const scanStatusEl = document.getElementById('scan-status') as HTMLElement;
    const scanProgressSourceEl = document.getElementById('scan-progress-source') as HTMLElement | null;
    const scanProgressMetaEl = document.getElementById('scan-progress-meta') as HTMLElement;
    const scanProgressBarEl = document.getElementById('scan-progress-bar') as HTMLElement;
    const scanProgressFileEl = document.getElementById('scan-progress-file') as HTMLElement;
    const scanPreflightEl = document.getElementById('scan-preflight') as HTMLElement;
    const selectedSourceIndicatorEl = document.getElementById('selected-source-indicator') as HTMLElement | null;
    const scanLogEl = document.getElementById('activity-log-list') as HTMLElement | null;
    const coverModal = document.getElementById('cover-modal') as HTMLElement;
    const coverImage = document.getElementById('cover-image') as HTMLImageElement;
    const coverTitle = document.getElementById('cover-title') as HTMLElement;
    const coverSubtitle = document.getElementById('cover-subtitle') as HTMLElement | null;
    const coverTidbits = document.getElementById('cover-tidbits') as HTMLElement | null;
    const coverNextTracks = document.getElementById('cover-next-tracks') as HTMLElement | null;
    const closeCover = document.getElementById('close-cover') as HTMLButtonElement;
    const warningBanner = document.getElementById('warning-banner') as HTMLElement;
    const statusbar = document.getElementById('statusbar') as HTMLElement | null;
    const songsFetchIndicatorEl = document.getElementById('songs-fetch-indicator') as HTMLElement | null;
    const nowPlayingBarEl = document.getElementById('now-playing-bar') as HTMLElement | null;
    const nowPlayingTitleEl = document.getElementById('now-playing-title') as HTMLElement | null;
    const nowPlayingMetaEl = document.getElementById('now-playing-meta') as HTMLElement | null;
    const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement | null;
    const artworkCandidatesModal = document.getElementById('artwork-candidates-modal') as HTMLElement | null;
    const artworkCandidatesTitleEl = document.getElementById('artwork-candidates-title') as HTMLElement | null;
    const artworkCandidatesSubtitleEl = document.getElementById('artwork-candidates-subtitle') as HTMLElement | null;
    const artworkCandidatesListEl = document.getElementById('artwork-candidates-list') as HTMLElement | null;
    const commandPaletteModal = document.getElementById('command-palette-modal') as HTMLElement | null;
    const commandPaletteInput = document.getElementById('command-palette-input') as HTMLInputElement | null;
    const commandPaletteList = document.getElementById('command-palette-list') as HTMLElement | null;
    const openCommandPaletteBtn = document.getElementById('open-command-palette-btn') as HTMLButtonElement | null;
    const closeCommandPaletteBtn = document.getElementById('close-command-palette') as HTMLButtonElement | null;
    const shortcutsModal = document.getElementById('shortcuts-modal') as HTMLElement | null;
    const closeShortcutsBtn = document.getElementById('close-shortcuts') as HTMLButtonElement | null;
    const editMetadataModal = document.getElementById('edit-metadata-modal') as HTMLElement | null;
    const closeEditMetadataBtn = document.getElementById('close-edit-metadata') as HTMLButtonElement | null;
    const editMetadataStatusEl = document.getElementById('edit-metadata-status') as HTMLElement | null;
    const saveEditMetadataBtn = document.getElementById('save-edit-metadata-btn') as HTMLButtonElement | null;
    const newSetModal = document.getElementById('new-set-modal') as HTMLElement | null;
    const closeNewSetModalBtn = document.getElementById('close-new-set-modal') as HTMLButtonElement | null;
    const cancelNewSetModalBtn = document.getElementById('cancel-new-set-modal-btn') as HTMLButtonElement | null;
    const createNewSetModalBtn = document.getElementById('create-new-set-modal-btn') as HTMLButtonElement | null;
    const detailNewSetNameInput = document.getElementById('detail-new-set-name') as HTMLInputElement | null;
    const newSetModalStatusEl = document.getElementById('new-set-modal-status') as HTMLElement | null;
    const deleteTrackModal = document.getElementById('delete-track-modal') as HTMLElement | null;
    const deleteTrackTitleEl = document.getElementById('delete-track-title') as HTMLElement | null;
    const deleteTrackMessageEl = document.getElementById('delete-track-message') as HTMLElement | null;
    const deleteTrackRemoveFileEl = document.getElementById('delete-track-remove-file') as HTMLInputElement | null;
    const closeDeleteTrackBtn = document.getElementById('close-delete-track') as HTMLButtonElement | null;
    const confirmDeleteTrackBtn = document.getElementById('confirm-delete-track-btn') as HTMLButtonElement | null;
    const quitAppModal = document.getElementById('quit-app-modal') as HTMLElement | null;
    const closeQuitAppBtn = document.getElementById('close-quit-app') as HTMLButtonElement | null;
    const cancelQuitAppBtn = document.getElementById('cancel-quit-app-btn') as HTMLButtonElement | null;
    const confirmQuitAppBtn = document.getElementById('confirm-quit-app-btn') as HTMLButtonElement | null;
    const tapBpmModal = document.getElementById('tap-bpm-modal') as HTMLElement | null;
    const googleAuthUpsellModal = document.getElementById('google-auth-upsell-modal') as HTMLElement | null;
    const googleDriveFolderModal = document.getElementById('google-drive-folder-modal') as HTMLElement | null;
    const cloudFolderModal = document.getElementById('cloud-folder-modal') as HTMLElement | null;
    const addMusicSourceModal = document.getElementById('add-music-source-modal') as HTMLElement | null;
    const googleAuthMainBtn = document.getElementById('google-auth-main-btn') as HTMLButtonElement | null;
    const googleAuthMainLabel = document.getElementById('google-auth-main-label') as HTMLElement | null;
    const vpnWarningModal = document.getElementById('vpn-warning-modal') as HTMLElement | null;
    const closeTapBpmBtn = document.getElementById('close-tap-bpm') as HTMLButtonElement | null;
    const closeGoogleAuthUpsellBtn = document.getElementById('close-google-auth-upsell') as HTMLButtonElement | null;
    const closeGoogleDriveFolderModalBtn = document.getElementById('close-google-drive-folder-modal') as HTMLButtonElement | null;
    const closeCloudFolderModalBtn = document.getElementById('close-cloud-folder-modal') as HTMLButtonElement | null;
    const closeAddMusicSourceModalBtn = document.getElementById('close-add-music-source-modal') as HTMLButtonElement | null;
    const tapBpmTrackLabelEl = document.getElementById('tap-bpm-track-label') as HTMLElement | null;
    const tapBpmValueEl = document.getElementById('tap-bpm-value') as HTMLElement | null;
    const tapBpmCountEl = document.getElementById('tap-bpm-count') as HTMLElement | null;
    const tapBpmConfidenceEl = document.getElementById('tap-bpm-confidence') as HTMLElement | null;
    const tapBpmManualInputEl = document.getElementById('tap-bpm-manual-input') as HTMLInputElement | null;
    const tapBpmStatusEl = document.getElementById('tap-bpm-status') as HTMLElement | null;
    const modalCloseTimers = new WeakMap<HTMLElement, number>();
    let pendingNewSetTrackId: number | null = null;
    let pendingNewSetSuggestedName = 'New playlist';

    function flashElementClass(el: HTMLElement | null, className: string, durationMs = 180) {
      if (!el) return;
      el.classList.remove(className);
      void el.offsetWidth;
      el.classList.add(className);
      window.setTimeout(() => {
        el.classList.remove(className);
      }, durationMs);
    }
    const tapBpmHalfBtn = document.getElementById('tap-bpm-half-btn') as HTMLButtonElement | null;
    const tapBpmDoubleBtn = document.getElementById('tap-bpm-double-btn') as HTMLButtonElement | null;
    const tapBpmResetBtn = document.getElementById('tap-bpm-reset-btn') as HTMLButtonElement | null;
    const tapBpmSaveBtn = document.getElementById('tap-bpm-save-btn') as HTMLButtonElement | null;
    const panelTrack = document.getElementById('panel-track') as HTMLElement;
    const panelSets = document.getElementById('panel-sets') as HTMLElement;
    const panelLibrary = document.getElementById('panel-library') as HTMLElement;
    const panelActivity = document.getElementById('panel-activity') as HTMLElement | null;
    const setsPanel = document.getElementById('sets-panel') as HTMLElement;
    const libraryPanel = document.getElementById('library-panel') as HTMLElement;
    const activityPanel = document.getElementById('activity-panel') as HTMLElement | null;
    const toastStack = document.getElementById('toast-stack') as HTMLElement;
    const quickChooseFolderBtn = document.getElementById('quick-choose-folder-btn') as HTMLButtonElement | null;
    const quickStartScanBtn = document.getElementById('quick-start-scan-btn') as HTMLButtonElement | null;
    const quickAnalyzeAllArtworkBtn = document.getElementById('quick-analyze-all-artwork-btn') as HTMLButtonElement | null;
    function getArtworkAnalysisProgressElements() {
      return {
        progressEl: document.getElementById('artwork-analysis-progress') as HTMLElement | null,
        statusEl: document.getElementById('artwork-analysis-status') as HTMLElement | null,
        metaEl: document.getElementById('artwork-analysis-meta') as HTMLElement | null,
        barEl: document.getElementById('artwork-analysis-progress-bar') as HTMLElement | null,
        detailEl: document.getElementById('artwork-analysis-detail') as HTMLElement | null,
      };
    }

    // ── State ─────────────────────────────────────────────────────────────────
    const activeTrackKey = 'dj-assist-active-track-id';
    const scanDirectoryKey = 'dj-assist-scan-directory';
    const listDensityKey = 'dj-assist-list-density';
    const preferencesKey = 'dj-assist-preferences';
    const recentNewTrackIdsKey = 'dj-assist-recent-new-track-ids';
    const googleAuthUpsellDismissedKey = 'dj-assist-google-auth-upsell-dismissed';
    const proUpgradeUrl = 'https://djassist.xyz/pro';
    const gdriveFavoritesKey = 'dj-assist-gdrive-favorites';
    const cloudFolderBrowserStateKey = 'dj-assist-cloud-folder-browser-state';
    const activityScanLogCollapsedKey = 'dj-assist-activity-scan-log-collapsed';
    const frontendLogCollapsedKey = 'dj-assist-frontend-log-collapsed';
    type Preferences = {
      rowEffects: boolean;
      rowWaveform: boolean;
      autoplayOnSelect: boolean;
      loadLibraryOnStartup: boolean;
      defaultListDensity: 'comfortable' | 'compact';
      collapseScanLog: boolean;
      scanProgressToasts: boolean;
      hideDuplicateCopies: boolean;
      listShowAlbum: boolean;
      listShowBitrate: boolean;
      listShowTags: boolean;
      listShowBpmSource: boolean;
      listShowKey: boolean;
      listShowLength: boolean;
      listShowRecent: boolean;
      listShowSourcePath: boolean;
      genreDisplay: GenreDisplayMode;
      /** Style to restore when genre markings are switched back on. */
      genreDisplayOn: Exclude<GenreDisplayMode, 'off'>;
      genreLookup: boolean;
      genreColors: Record<string, string>;
      theme: ThemePreference;
    };
    const defaultPreferences: Preferences = {
      rowEffects: true,
      rowWaveform: true,
      autoplayOnSelect: true,
      loadLibraryOnStartup: true,
      defaultListDensity: 'comfortable',
      collapseScanLog: true,
      scanProgressToasts: isDebugFlavor,
      hideDuplicateCopies: false,
      listShowAlbum: true,
      listShowBitrate: true,
      listShowTags: true,
      listShowBpmSource: false,
      listShowKey: true,
      listShowLength: true,
      listShowRecent: true,
      listShowSourcePath: true,
      genreDisplay: 'stripe',
      genreDisplayOn: 'stripe',
      genreLookup: true,
      genreColors: {},
      theme: 'system',
    };
    let activeTrackId: number | null = null;
    let activeScanJobId: string | null = null;
    let activeScanStatus = 'idle';
    let activeScanUnsubscribe: (() => void) | null = null;
    let backgroundRefreshTimer: ReturnType<typeof setInterval> | null = null;
    let genreBackfillReloadTimer: ReturnType<typeof setTimeout> | null = null;
    // Online genre lookup progress (polled while it runs).
    let genreLookupState: { state: string; total: number; done: number; found: number; pending: number; message: string } | null = null;
    let genreLookupPollTimer: ReturnType<typeof setTimeout> | null = null;
    let genreLookupRequested = false;
    let genreLookupCheckedAt = 0;
    let genreLookupReloadedAt = 0;
    let genreColorsSignature = '';
    let queuedDbRefreshTimer: ReturnType<typeof setTimeout> | null = null;
    let refreshInFlight = false;
    let refreshQueued = false;
    let lastDbRefreshAt = 0;
    let tracks: Record<string, unknown>[] = [];
    let sortMode = 'bpm-asc';
    let activeArtistScope = '';
    let activeAlbumScope = '';
    let sets: Record<string, unknown>[] = [];
    let scanHistory: Record<string, unknown>[] = [];
    let libraryOverview: Record<string, unknown> | null = null;
    let watchFolders: Record<string, unknown>[] = [];
    let runtimeHealth: Record<string, unknown> | null = null;
    let googleDriveFiles: Record<string, unknown>[] = [];
    let googleDriveFolders: Record<string, unknown>[] = [];
    let googleDriveFolderFiles: Record<string, unknown>[] = [];
    let googleDriveFolderSearchQuery = '';
    let googleDriveFolderSearchRequestSeq = 0;
    let spotifySettingsBusy = false;
    let googleOauthSettingsBusy = false;
    let googleDriveImportBusy = false;
    let googleDriveFilesBusy = false;
    let googleDriveFilesLoaded = false;
    let folderSyncBusy = false;
    let artworkAnalysisState: ArtworkAnalysisState = 'idle';
    let artworkAnalysisCurrent = 0;
    let artworkAnalysisTotal = 0;
    let artworkAnalysisSucceeded = 0;
    let artworkAnalysisFailed = 0;
    let artworkAnalysisDetail = 'Waiting to start.';
    const autoArtworkScanJobIds = new Set<string>();
    let googleDriveFoldersBusy = false;
    let googleDriveFolderFilesBusy = false;
    let serverSettingsBusy = false;
    let scanProfileSettingsBusy = false;
    let activeSetId: number | null = null;
    let setsLoaded = false;
    const playlistDropBindings = new WeakMap<HTMLElement, number>();
    const playlistHeaderClickSuppressionUntil = new Map<number, number>();
    const playlistPendingAdds = new Set<string>();
    let activeQuickFilter = '';
    let preScanTrackIds = new Set<number>();
    let hasScanBaseline = false;
    let recentNewTrackIds = new Set<number>();
    let nowPlayingTrackId: number | null = null;
    let audioMuted = false;
    let currentPanel: 'track' | 'sets' | 'library' | 'activity' = 'track';
    let tapBpmTrackId: number | null = null;
    let tapBpmTapTimes: number[] = [];
    let tapBpmValue = 0;
    let playbackQueue: number[] = [];
    let scanLogFlushTimer: ReturnType<typeof setTimeout> | null = null;
    let activityLogAutoRefreshTimer: ReturnType<typeof setInterval> | null = null;
    let googleAuthUpsellEvaluated = false;
    let scanSourceMode: ScanSourceMode = 'local';
    let dismissedSelectedSourceLabel = '';
    let dismissedSelectedSourceIndicatorLabel = '';
    let selectedSourceIndicatorVisible = false;
    let selectedGoogleDriveFolders: Array<{ id: string; name: string }> = [];
    let favoritedGoogleDriveFolders: Array<{ id: string; name: string }> = [];
    let gdriveDragSelecting = false;
    let gdriveDragSelectAction: 'add' | 'remove' = 'add';
    const gdriveDragProcessedIds = new Set<string>();
    let gdriveDragGestureRowId: string | null = null;
    let cloudFolderBrowserProvider: CloudImportProvider | null = null;
    let cloudFolderTrail: Array<{ id: string; name: string }> = [];
    let cloudFolderFiles: Record<string, unknown>[] = [];
    let cloudFolders: Record<string, unknown>[] = [];
    let cloudFolderSearchQuery = '';
    let cloudFolderSearchRequestSeq = 0;
    let cloudFoldersBusy = false;
    let cloudFolderFilesBusy = false;
    let selectedCloudImportFolders: Record<CloudImportProvider, Array<{ id: string; name: string }>> = {
      dropbox: [],
    };
    let savedCloudFolderBrowserState: Record<CloudImportProvider, Array<{ id: string; name: string }>> = {
      dropbox: [],
    };
    let googleDriveFolderTrail: Array<{ id: string; name: string }> = [];
    let pendingScanLogEntries: Array<{
      message: string;
      level: 'info' | 'warning' | 'error' | 'success';
      timestamp: string;
      timestampLabel: string;
      eventType?: string;
    }> = [];
    let activityLogFilter: 'all' | 'bpm-missing' = 'all';
    let recentServerCallEntries: Array<{
      message: string;
      level: 'info' | 'warning' | 'error' | 'success';
      timestamp: string;
      timestampLabel: string;
      trackLabel: string;
      detail: string;
    }> = [];
    let frontendLogSignature = '';
    let frontendLogPathLabel = '';
    let frontendLogRefreshInFlight = false;
    const failedClientLogWarnings = new Set<string>();
    const recentScanLogSignatures = new Map<string, number>();
    let queuedRefreshMode: 'light' | 'full' | null = null;
    let commandPaletteResults: Array<{ label: string; meta: string; kind: 'command' | 'track' | 'artist'; run: () => void }> = [];
    let commandPaletteActiveIndex = 0;
    let currentRenderedList: Record<string, unknown>[] = [];
    let frozenTrackIdsDuringScan: number[] | null = null;
    let duplicateTrackIds = new Set<number>();
    let duplicateRepresentativeTrackIds = new Set<number>();
    let lastUndoAction: null | {
      kind: 'delete' | 'bulk-edit';
      label: string;
      tracks: Record<string, unknown>[];
      deleteFiles?: boolean;
    } = null;
    let googleDriveImportProgressTimer: number | null = null;
    let googleDriveImportAbortController: AbortController | null = null;
    let autoArtFetchTimer: ReturnType<typeof setTimeout> | null = null;
    let googleSignInPendingAt: number | null = null;
    let googleSignInPollTimer: ReturnType<typeof setInterval> | null = null;
    let googleDriveImportToastSignature = '';
    let googleDriveImportUiSignature = '';
    let googleDriveImportStage: GoogleDriveImportStage = 'idle';
    let googleDriveImportStageLabel = 'Ready to import';
    let googleDriveImportStageDetail = 'Choose a Drive scope and start the import.';
    let googleDriveImportStageCurrent = 0;
    let googleDriveImportStageTotal = 0;
    let googleDriveImportStageMeta = 'No import running';
    let googleDriveImportScopeLabel = 'All audio files in Google Drive';
    let googleDriveImportStatusMessage = 'Ready to import.';
    let googleDriveImportStatusState: 'idle' | 'saving' | 'success' | 'error' = 'idle';
    let googleDriveImportFailedCount = 0;
    let googleDriveImportMetadataActivityTimestamp = '';
    const cloudImportState: Record<CloudImportProvider, {
      stage: CloudImportStage;
      label: string;
      detail: string;
      current: number;
      total: number;
      meta: string;
      busy: boolean;
      statusMessage: string;
      statusState: 'idle' | 'saving' | 'success' | 'error';
      scopeLabel: string;
      toastSignature: string;
      uiSignature: string;
      metadataActivityTimestamp: string;
    }> = {
      dropbox: {
        stage: 'idle',
        label: 'Ready to import',
        detail: 'Sign in and choose a Dropbox source.',
        current: 0,
        total: 0,
        meta: 'No import running',
        busy: false,
        statusMessage: 'Ready to import.',
        statusState: 'idle',
        scopeLabel: 'All audio files in Dropbox',
        toastSignature: '',
        uiSignature: '',
        metadataActivityTimestamp: '',
      },
    };
    const cloudImportAbortControllers: Record<CloudImportProvider, AbortController | null> = {
      dropbox: null,
    };
    let scanProgressSourceLabel = 'Local scan';
    let scanCancelInFlight = false;
    let serverAccountSession: Record<string, unknown> | null = null;
    let serverEntitlements = new Set<string>();
    let serverDeviceRegistrationAttempted = false;
    let localScanToastLastAt = 0;
    let localScanToastLastPercentBucket = -1;
    let localScanToastLastLabel = '';
    let listIsVirtualized = false;
    let listScrollRaf = 0;
    let activeKeyboardPane: 'list' | 'detail' = 'list';
    let selectedDetailTrackId: number | null = null;
    let pendingTrackDetailTimer: ReturnType<typeof setTimeout> | null = null;
    let trackDetailRequestToken = 0;
    let nextTracksRefreshToken = 0;
    let trackDetailAbortController: AbortController | null = null;
    let artworkCandidateModalTrackId: number | null = null;
    let artworkCandidateModalTrackLabel = '';
    let artworkCandidateModalCurrentUrl = '';
    let artworkCandidateModalCandidates: Array<{ url: string; label: string; provider: string; source: string; width: number | undefined; height: number | undefined }> = [];
    let saveEditMetadataInFlight = false;
    let quitAppInFlight = false;
    let pendingDeleteTrackIds: number[] = [];
    let pendingDeleteSource: 'single' | 'bulk' = 'single';
    let lastDeleteShortcutAt = 0;
    const deleteShortcutDoubleTapMs = 500;
    const cloudImportProgressTimers: Partial<Record<CloudImportProvider, number>> = {};
    let activeCloudImportProvider: CloudImportProvider | null = null;
    let includeUnknownArtistsInNextTracks = false;
    let nextTracksIntent: 'safe' | 'up' | 'down' | 'same' = 'safe';
    const trackMultipliers: Record<number, number> = {};
    const nextTracksByTrackId: Record<number, Record<string, unknown>[]> = {};
    const nextTracksPageByTrackId: Record<number, number> = {};
    const detailSectionCollapsed: Record<string, boolean> = {};
    const detailModeByTrackId: Record<number, 'overview' | 'match' | 'related'> = {};
    const setSuggestionPageBySetId: Record<number, number> = {};
    const selectedTrackIds = new Set<number>();
    let selectionFlashTrackId: number | null = null;
    let selectionFlashTimer: ReturnType<typeof setTimeout> | null = null;
    let preferences: Preferences = { ...defaultPreferences };
    let activeGenreFilter = '';
    let savedFilters: SavedFilter[] = loadSavedFilters();
    let savingFilterDraft = false;
    const setReorderUndo = new Map<number, string[]>();

    // ── Utilities ─────────────────────────────────────────────────────────────
    function esc(value: unknown): string {
      return String(value ?? '').replace(
        /[&<>"']/g,
        (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s] ?? s),
      );
    }

    function formatDuration(seconds: unknown): string {
      if (!seconds) return '--:--';
      const s = Number(seconds);
      const minutes = Math.floor(s / 60);
      const remainder = Math.floor(s % 60);
      return `${minutes}:${String(remainder).padStart(2, '0')}`;
    }

    function formatBitrate(value: unknown): string {
      const bitrate = Number(value ?? 0);
      if (!Number.isFinite(bitrate) || bitrate <= 0) return '-- kbps';
      return `${Math.round(bitrate)} kbps`;
    }

    function normalizeText(value: unknown): string {
      return String(value ?? '').trim().toLocaleLowerCase();
    }

    function albumNameFor(track: Record<string, unknown>): string {
      return String(track.album ?? track.spotify_album_name ?? '').trim();
    }

    function parsePreferences(value: string | null): Preferences {
      if (!value) return { ...defaultPreferences };
      try {
        const parsed = JSON.parse(value) as Partial<Preferences>;
        return {
          rowEffects: parsed.rowEffects !== false,
          rowWaveform: parsed.rowWaveform !== false,
          autoplayOnSelect: parsed.autoplayOnSelect !== false,
          loadLibraryOnStartup: parsed.loadLibraryOnStartup !== false,
          defaultListDensity: parsed.defaultListDensity === 'compact' ? 'compact' : 'comfortable',
          collapseScanLog: parsed.collapseScanLog !== false,
          scanProgressToasts: parsed.scanProgressToasts === undefined ? defaultPreferences.scanProgressToasts : parsed.scanProgressToasts !== false,
          hideDuplicateCopies: parsed.hideDuplicateCopies === true,
          listShowAlbum: parsed.listShowAlbum !== false,
          listShowBitrate: parsed.listShowBitrate !== false,
          listShowTags: parsed.listShowTags !== false,
          listShowBpmSource: parsed.listShowBpmSource === true,
          listShowKey: parsed.listShowKey !== false,
          listShowLength: parsed.listShowLength !== false,
          listShowRecent: parsed.listShowRecent !== false,
          listShowSourcePath: parsed.listShowSourcePath !== false,
          genreDisplay: parseGenreDisplayMode(parsed.genreDisplay),
          genreDisplayOn: (() => {
            const mode = parseGenreDisplayMode(parsed.genreDisplayOn ?? parsed.genreDisplay);
            return mode === 'off' ? 'stripe' : mode;
          })(),
          genreLookup: parsed.genreLookup !== false,
          genreColors: parsed.genreColors && typeof parsed.genreColors === 'object'
            ? Object.fromEntries(Object.entries(parsed.genreColors).filter(([, color]) => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)))
            : {},
          theme: parseThemePreference(parsed.theme),
        };
      } catch {
        return { ...defaultPreferences };
      }
    }

    function savePreferences() {
      try {
        localStorage.setItem(preferencesKey, JSON.stringify(preferences));
      } catch {
        /* ignore */
      }
    }

    function persistRecentNewTrackIds() {
      try {
        localStorage.setItem(recentNewTrackIdsKey, JSON.stringify([...recentNewTrackIds]));
      } catch {
        /* ignore */
      }
    }

    function matchesBrowseScope(track: Record<string, unknown>): boolean {
      const artistMatches = !activeArtistScope || normalizeText(track.artist) === normalizeText(activeArtistScope);
      const albumMatches = !activeAlbumScope || normalizeText(albumNameFor(track)) === normalizeText(activeAlbumScope);
      return artistMatches && albumMatches;
    }

    function artistAlbums(artist: string): string[] {
      if (!artist) return [];
      const normalizedArtist = normalizeText(artist);
      const albums = new Set<string>();
      for (const track of tracks) {
        if (normalizeText(track.artist) !== normalizedArtist) continue;
        const album = albumNameFor(track);
        if (album) albums.add(album);
      }
      return [...albums].sort((a, b) => a.localeCompare(b));
    }

    function uniqueSortedTrackValues(key: 'artist' | 'album'): string[] {
      const values = new Set<string>();
      for (const track of tracks) {
        const raw = key === 'artist'
          ? String(track.artist ?? '').trim()
          : String(track.album ?? track.spotify_album_name ?? '').trim();
        if (raw) values.add(raw);
      }
      return [...values].sort((a, b) => a.localeCompare(b));
    }

    function refreshMetadataSuggestionLists() {
      const artistList = document.getElementById('artist-suggestions') as HTMLDataListElement | null;
      const albumList = document.getElementById('album-suggestions') as HTMLDataListElement | null;
      if (artistList) {
        artistList.innerHTML = uniqueSortedTrackValues('artist')
          .slice(0, 800)
          .map((value) => `<option value="${esc(value)}"></option>`)
          .join('');
      }
      if (albumList) {
        albumList.innerHTML = uniqueSortedTrackValues('album')
          .slice(0, 800)
          .map((value) => `<option value="${esc(value)}"></option>`)
          .join('');
      }
    }

    function metadataSuggestionKeyForInput(input: HTMLInputElement | null): 'artist' | 'album' | null {
      if (!input) return null;
      if (input.id === 'edit-meta-artist' || input.id === 'meta-artist') return 'artist';
      if (input.id === 'edit-meta-album' || input.id === 'meta-album') return 'album';
      return null;
    }

    function filteredSuggestionValues(key: 'artist' | 'album', query: string): string[] {
      const normalized = normalizeText(query);
      return uniqueSortedTrackValues(key)
        .filter((value) => !normalized || normalizeText(value).includes(normalized))
        .slice(0, 100);
    }

    function syncMetadataSuggestions(input: HTMLInputElement | null, options: { openPicker?: boolean; closeOnExactMatch?: boolean } = {}) {
      if (!input) return;
      const key = metadataSuggestionKeyForInput(input);
      if (!key) return;
      const listId = key === 'artist' ? 'artist-suggestions' : 'album-suggestions';
      const list = document.getElementById(listId) as HTMLDataListElement | null;
      const matches = filteredSuggestionValues(key, input.value);
      const normalizedValue = normalizeText(input.value);
      const exactMatch = Boolean(normalizedValue) && matches.some((value) => normalizeText(value) === normalizedValue);

      if (list) {
        list.innerHTML = matches.map((value) => `<option value="${esc(value)}"></option>`).join('');
      }

      if (!matches.length || exactMatch) {
        input.removeAttribute('list');
        if (exactMatch && options.closeOnExactMatch) input.blur();
        return;
      }

      input.setAttribute('list', listId);
      if (!options.openPicker) return;
      const pickerCapable = input as HTMLInputElement & { showPicker?: () => void };
      if (typeof pickerCapable.showPicker === 'function') {
        try {
          pickerCapable.showPicker();
          return;
        } catch {
          /* fall through */
        }
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function showInputSuggestions(input: HTMLInputElement | null) {
      syncMetadataSuggestions(input, { openPicker: true });
    }

    function relatedArtistTracks(track: Record<string, unknown>): Record<string, unknown>[] {
      const artist = normalizeText(track.artist);
      if (!artist) return [];
      return tracks
        .filter((item) => item.id !== track.id && normalizeText(item.artist) === artist)
        .sort(compareTracks)
        .slice(0, 12);
    }

    function isUnknownArtistName(value: unknown): boolean {
      const normalized = normalizeText(value);
      return !normalized || normalized === 'unknown artist';
    }

    function renderBrowseScope() {
      if (!activeArtistScope && !activeAlbumScope) {
        browseScopeEl.innerHTML = '<span class="browse-scope-empty">Viewing full collection</span>';
        return;
      }
      const parts = [];
      if (activeArtistScope) {
        parts.push(`<button type="button" class="scope-pill" data-nav-kind="artist" data-nav-value="${esc(activeArtistScope)}">Artist: ${esc(activeArtistScope)}</button>`);
      }
      if (activeAlbumScope) {
        parts.push(`<button type="button" class="scope-pill" data-nav-kind="album" data-nav-value="${esc(activeAlbumScope)}">Album: ${esc(activeAlbumScope)}</button>`);
      }
      browseScopeEl.innerHTML = `
        <span class="browse-scope-label">Scope</span>
        ${parts.join('')}
        <button type="button" class="scope-clear-btn" id="browse-scope-clear">Clear</button>
      `;
      document.getElementById('browse-scope-clear')?.addEventListener('click', () => {
        activeArtistScope = '';
        activeAlbumScope = '';
        renderBrowseScope();
        renderList(tracks);
      });
    }

    function navigateLibrary(kind: 'artist' | 'album', value: string, artistForAlbum = '') {
      if (kind === 'artist') {
        activeArtistScope = value.trim();
        activeAlbumScope = '';
      } else {
        activeAlbumScope = value.trim();
        if (artistForAlbum.trim()) activeArtistScope = artistForAlbum.trim();
      }
      renderBrowseScope();
      renderList(tracks);
    }

    function hasActiveCollectionFilters() {
      return Boolean(
        searchEl.value.trim() ||
        bpmMinEl.value ||
        bpmMaxEl.value ||
        keyFilterEl.value ||
        showOnlyNoBpmEl?.checked ||
        showPendingGoogleDriveImportsEl?.checked ||
        hideUnknownArtistsEl.checked ||
        activeQuickFilter ||
        activeGenreFilter ||
        activeArtistScope ||
        activeAlbumScope,
      );
    }

    function clearCollectionFiltersAndScope() {
      searchEl.value = '';
      bpmMinEl.value = '';
      bpmMaxEl.value = '';
      keyFilterEl.value = '';
      if (showOnlyNoBpmEl) showOnlyNoBpmEl.checked = false;
      if (showPendingGoogleDriveImportsEl) showPendingGoogleDriveImportsEl.checked = false;
      hideUnknownArtistsEl.checked = false;
      activeQuickFilter = '';
      activeGenreFilter = '';
      activeArtistScope = '';
      activeAlbumScope = '';
      syncKeyWheelButton();
      renderQuickFilters();
      renderBrowseScope();
      void loadTracks();
    }

    function bindLibraryNavLinks(root: ParentNode) {
      root.querySelectorAll('[data-nav-kind][data-nav-value]').forEach((node) => {
        node.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          const target = event.currentTarget as HTMLElement;
          const kind = target.dataset.navKind === 'album' ? 'album' : 'artist';
          const value = target.dataset.navValue ?? '';
          const artist = target.dataset.navArtist ?? '';
          navigateLibrary(kind, value, artist);
        });
      });
    }

    function showToast(
      message: string,
      tone: 'info' | 'success' | 'warning' | 'error' = 'info',
      action?: { label: string; onClick: () => void },
      options: { toastKey?: string; autoHideMs?: number | null } = {},
    ) {
      if (!toastStack) return;
      if (isProdFlavor && tone !== 'warning' && tone !== 'error' && !action && !options.toastKey) return;
      const toastKey = String(options.toastKey ?? '').trim();
      const existing = toastKey
        ? toastStack.querySelector<HTMLElement>(`.toast[data-toast-key="${CSS.escape(toastKey)}"]`)
        : null;
      const toast = existing ?? document.createElement('div');
      toast.className = `toast ${tone}`;
      if (toastKey) toast.dataset.toastKey = toastKey;
      if (action) {
        toast.innerHTML = `<span>${esc(message)}</span><button type="button" class="toast-action">${esc(action.label)}</button>`;
        toast.querySelector('.toast-action')?.addEventListener('click', (event) => {
          event.stopPropagation();
          action.onClick();
          toast.remove();
        });
      } else {
        toast.textContent = message;
      }
      if (!existing) toastStack.appendChild(toast);
      requestAnimationFrame(() => toast.classList.add('visible'));
      const remove = () => {
        toast.classList.remove('visible');
        setTimeout(() => toast.remove(), 180);
      };
      toast.addEventListener('click', remove);
      const priorTimer = Number(toast.dataset.timerId ?? 0);
      if (priorTimer) window.clearTimeout(priorTimer);
      const autoHideMs = options.autoHideMs === undefined ? 3400 : options.autoHideMs;
      if (autoHideMs != null && autoHideMs > 0) {
        const timerId = window.setTimeout(remove, autoHideMs);
        toast.dataset.timerId = String(timerId);
      } else {
        delete toast.dataset.timerId;
      }
    }

    function removeToastByKey(toastKey: string) {
      if (!toastStack) return;
      const toast = toastStack.querySelector<HTMLElement>(`.toast[data-toast-key="${CSS.escape(toastKey)}"]`);
      if (!toast) return;
      const priorTimer = Number(toast.dataset.timerId ?? 0);
      if (priorTimer) window.clearTimeout(priorTimer);
      toast.classList.remove('visible');
      setTimeout(() => toast.remove(), 180);
    }

    function syncProgressToastPreference() {
      if (preferences.scanProgressToasts) return;
      removeToastByKey('local-scan-progress');
      removeToastByKey('google-drive-import-progress');
      removeToastByKey('dropbox-import-progress');
      removeToastByKey('artwork-analysis-progress');
    }

    function isGoogleDriveImportToastEvent(event: string) {
      return !event.startsWith('local_metadata_');
    }

    function showProgressToast(
      toastKey: 'local-scan-progress' | 'google-drive-import-progress' | 'dropbox-import-progress' | 'artwork-analysis-progress',
      message: string,
      tone: 'info' | 'success' | 'warning' | 'error' = 'info',
      done = false,
    ) {
      if (!preferences.scanProgressToasts) {
        removeToastByKey(toastKey);
        return;
      }
      showToast(message, tone, undefined, {
        toastKey,
        autoHideMs: done ? 2600 : null,
      });
    }

    function maybeShowLocalScanProgressToast(current: number, total: number, label: string) {
      if (!preferences.scanProgressToasts) return;
      const now = Date.now();
      const percentBucket = total > 0 ? Math.floor((Math.max(0, current) / Math.max(1, total)) * 20) : -1;
      const normalizedLabel = String(label ?? '').trim();
      const shouldUpdate = (
        now - localScanToastLastAt >= 2500
        || percentBucket !== localScanToastLastPercentBucket
        || normalizedLabel !== localScanToastLastLabel
      );
      if (!shouldUpdate) return;
      localScanToastLastAt = now;
      localScanToastLastPercentBucket = percentBucket;
      localScanToastLastLabel = normalizedLabel;
      const progressLabel = total > 0
        ? `Scanning collection ${current}/${total}${normalizedLabel ? ` · ${normalizedLabel}` : ''}`
        : `Scanning collection${normalizedLabel ? ` · ${normalizedLabel}` : ''}`;
      showProgressToast('local-scan-progress', progressLabel, 'info', false);
    }

    function applyGoogleDriveImportUiProgress(entry: Record<string, unknown>) {
      const message = String(entry.message ?? 'Google Drive import in progress.');
      const level = String(entry.level ?? 'info');
      const context = entry.context && typeof entry.context === 'object'
        ? entry.context as Record<string, unknown>
        : {};
      const event = String(context.event ?? '').trim();
      const tone = level === 'error' ? 'error' : level === 'warning' ? 'error' : level === 'success' ? 'success' : 'saving';
      setGoogleDriveImportStatus(message, tone);

      if (event === 'local_metadata_started' || event === 'local_metadata_completed' || event === 'local_metadata_failed') {
        const current = Number(context.index ?? 0);
        const total = Number(context.total ?? 0);
        setGoogleDriveImportStageState({
          stage: 'enriching',
          label: 'Reading embedded metadata',
          detail: total > 0 ? `${current} of ${total} files` : 'Processing downloaded Drive files',
          current,
          total,
          meta: total > 0 ? `${Math.max(0, total - current)} remaining · details in Activity tab` : 'Processing downloaded Drive files',
        });
        setScanProgress(current, total, 'Reading embedded metadata');
        return;
      }

      if (event === 'drive_page_loaded') {
        const buffered = Number(context.totalBuffered ?? 0);
        const maxFiles = Number(context.maxFiles ?? 0);
        const page = Number(context.page ?? 1);
        const hasNext = Boolean(context.hasNextPage);
        setGoogleDriveImportStageState({
          stage: 'discovering',
          label: 'Loading Google Drive file list',
          detail: `Page ${page}${hasNext ? ' loaded, more remaining' : ' loaded'}`,
          current: buffered,
          total: maxFiles > 0 ? maxFiles : (hasNext ? 0 : buffered),
          meta: `${buffered} audio files discovered so far`,
        });
        setScanProgress(buffered, maxFiles > 0 ? maxFiles : (hasNext ? 0 : buffered), `Loading Google Drive pages · page ${page}`);
        return;
      }

      if (event === 'local_import_completed') {
        const total = Number(context.totalBuffered ?? 0);
        const added = Number(context.localImported ?? 0);
        const updated = Number(context.localUpdated ?? 0);
        googleDriveImportFailedCount = 0;
        setGoogleDriveImportStageState({
          stage: 'importing',
          label: 'Saving Drive entries locally',
          detail: `${added} added, ${updated} updated`,
          current: total,
          total,
          meta: `${total} Drive files prepared in the app database`,
        });
        setScanProgress(total, total, 'Imported file list locally');
        return;
      }

      if (event === 'local_metadata_summary') {
        const total = Number(context.total ?? 0);
        const succeeded = Number(context.succeeded ?? 0);
        const failed = Number(context.failed ?? 0);
        googleDriveImportFailedCount = failed;
        setGoogleDriveImportStageState({
          stage: 'enriching',
          label: 'Embedded metadata complete',
          detail: `${succeeded} succeeded${failed ? `, ${failed} failed` : ''}`,
          current: total,
          total,
          meta: 'Preparing server sync',
        });
        setScanProgress(total, total, 'Local metadata enrichment complete');
        return;
      }

      if (event === 'started') {
        googleDriveImportFailedCount = 0;
        const maxFiles = Number(context.maxFiles ?? 0);
        setGoogleDriveImportStageState({
          stage: 'discovering',
          label: 'Starting Google Drive import',
          detail: selectedGoogleDriveFolderLabel(),
          current: 0,
          total: maxFiles > 0 ? maxFiles : 0,
          meta: maxFiles > 0
            ? `Connecting to Google Drive and enumerating up to ${maxFiles} audio files`
            : 'Connecting to Google Drive and enumerating audio files',
        });
        setScanProgress(0, maxFiles > 0 ? maxFiles : 0, selectedGoogleDriveFolderLabel());
        return;
      }

      if (event === 'server_import_started') {
        const total = googleDriveImportStageTotal;
        setGoogleDriveImportStageState({
          stage: 'syncing',
          label: 'Syncing import to server',
          detail: selectedGoogleDriveFolderLabel(),
          current: total,
          total,
          meta: 'Uploading prepared Drive metadata',
        });
        return;
      }

      if (event === 'server_import_response') {
        setGoogleDriveImportStageState({
          stage: level === 'success' ? 'complete' : 'error',
          label: level === 'success' ? 'Server sync complete' : 'Server sync needs attention',
          detail: `Server response ${Number(context.status ?? 0) || '--'}`,
          current: googleDriveImportStageTotal,
          total: googleDriveImportStageTotal,
          meta: level === 'success' ? 'Import pipeline finished' : 'Review the server response',
        });
        return;
      }

      if (event === 'failed') {
        setGoogleDriveImportStageState({
          stage: 'error',
          label: 'Import failed',
          detail: String(context.error ?? 'Unknown error'),
          current: 0,
          total: 0,
          meta: 'The import stopped before completion',
        });
      }
    }

    async function pollGoogleDriveImportProgress() {
      if (!googleDriveImportBusy) return;
      try {
        const response = await fetch('/api/logs/client?limit=120');
        if (!response.ok) return;
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        const entries = Array.isArray(payload.entries) ? payload.entries as Record<string, unknown>[] : [];
        const latest = entries
          .filter((entry) => String(entry.category ?? '') === 'google-drive-import')
          .sort((a, b) => Date.parse(String(b.timestamp ?? '')) - Date.parse(String(a.timestamp ?? '')))
          [0];
        if (!latest) return;
        const signature = JSON.stringify([
          String(latest.timestamp ?? ''),
          String(latest.level ?? 'info'),
          String(latest.message ?? ''),
        ]);
        if (signature !== googleDriveImportUiSignature) {
          googleDriveImportUiSignature = signature;
          applyGoogleDriveImportUiProgress(latest);
        }
        const event = String((latest.context && typeof latest.context === 'object' ? (latest.context as Record<string, unknown>).event : '') ?? '').trim();
        if (preferences.scanProgressToasts && signature !== googleDriveImportToastSignature && isGoogleDriveImportToastEvent(event)) {
          googleDriveImportToastSignature = signature;
          const level = String(latest.level ?? 'info');
          const tone = level === 'error' ? 'error' : level === 'warning' ? 'warning' : level === 'success' ? 'success' : 'info';
          showProgressToast('google-drive-import-progress', String(latest.message ?? 'Google Drive import in progress.'), tone, tone === 'success');
        }

        // Route per-file metadata events to the Activity tab backend log.
        const newMetadataEntries = entries
          .filter((entry) => {
            if (String(entry.category ?? '') !== 'google-drive-import') return false;
            const ctx = entry.context && typeof entry.context === 'object'
              ? entry.context as Record<string, unknown>
              : {};
            const ev = String(ctx.event ?? '').trim();
            return ev === 'local_metadata_completed' || ev === 'local_metadata_failed';
          })
          .filter((entry) => {
            const ts = String(entry.timestamp ?? '').trim();
            return ts && ts > googleDriveImportMetadataActivityTimestamp;
          })
          .reverse(); // oldest first so Activity tab shows them in order
        for (const entry of newMetadataEntries) {
          const ts = String(entry.timestamp ?? '').trim();
          const ctx = entry.context as Record<string, unknown>;
          const ev = String(ctx.event ?? '').trim();
          const name = String(ctx.name ?? '').trim();
          const index = Number(ctx.index ?? 0);
          const total = Number(ctx.total ?? 0);
          const lvl: 'info' | 'warning' = ev === 'local_metadata_failed' ? 'warning' : 'info';
          const msg = ev === 'local_metadata_failed'
            ? `Metadata failed ${index}/${total}: ${name}`
            : `Metadata read ${index}/${total}: ${name}`;
          appendScanLog(msg, lvl, ctx, { timestamp: ts });
          googleDriveImportMetadataActivityTimestamp = ts;
        }
      } catch {
        // Ignore progress polling failures.
      }
    }

    function stopGoogleDriveImportProgressPolling() {
      if (googleDriveImportProgressTimer) {
        window.clearInterval(googleDriveImportProgressTimer);
        googleDriveImportProgressTimer = null;
      }
      googleDriveImportUiSignature = '';
      googleDriveImportToastSignature = '';
      googleDriveImportMetadataActivityTimestamp = '';
      removeToastByKey('google-drive-import-progress');
    }

    function startGoogleDriveImportProgressPolling() {
      stopGoogleDriveImportProgressPolling();
      if (preferences.scanProgressToasts) {
        showProgressToast('google-drive-import-progress', `Google Drive import started · ${selectedGoogleDriveFolderLabel()}`, 'info', false);
      }
      void pollGoogleDriveImportProgress();
      googleDriveImportProgressTimer = window.setInterval(() => {
        void pollGoogleDriveImportProgress();
      }, 1000);
    }

    function updateTapBpmUi() {
      if (tapBpmValueEl) tapBpmValueEl.textContent = tapBpmValue > 0 ? String(Math.round(tapBpmValue)) : '--';
      if (tapBpmCountEl) tapBpmCountEl.textContent = String(tapBpmTapTimes.length);
      if (tapBpmConfidenceEl) {
        const currentTrack = tapBpmTrackId == null ? null : tracks.find((track) => Number(track.id) === tapBpmTrackId) ?? null;
        const analyzerConfidence = Number(currentTrack?.bpm_confidence ?? 0);
        tapBpmConfidenceEl.textContent = tapBpmTapTimes.length >= 4
          ? tapBpmConfidence()
          : analyzerConfidence > 0 ? analyzerConfidenceLabel(analyzerConfidence) : 'Low';
      }
      if (tapBpmManualInputEl && document.activeElement !== tapBpmManualInputEl) {
        tapBpmManualInputEl.value = tapBpmValue > 0 ? String(Math.round(tapBpmValue)) : '';
      }
      if (tapBpmSaveBtn) tapBpmSaveBtn.disabled = !(tapBpmTrackId != null && tapBpmValue > 0);
    }

    function resetTapBpmState() {
      tapBpmTapTimes = [];
      tapBpmValue = 0;
      if (tapBpmStatusEl) tapBpmStatusEl.textContent = 'Press Space repeatedly to tap the beat.';
      updateTapBpmUi();
    }

    function normalizeTapBpm(value: number) {
      let bpm = value;
      while (bpm < 70) bpm *= 2;
      while (bpm > 175) bpm /= 2;
      return bpm;
    }

    function computeTapBpmFromTimes(times: number[]) {
      if (times.length < 4) return 0;
      const intervals = times
        .slice(1)
        .map((time, index) => time - times[index])
        .filter((delta) => delta >= 240 && delta <= 2000);
      if (intervals.length < 3) return 0;
      const sorted = [...intervals].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      const stable = intervals.filter((delta) => Math.abs(delta - median) <= 180);
      const usable = stable.length >= 3 ? stable : intervals;
      const average = usable.reduce((sum, value) => sum + value, 0) / usable.length;
      if (!Number.isFinite(average) || average <= 0) return 0;
      return Math.round(normalizeTapBpm(60000 / average) * 10) / 10;
    }

    function tapBpmConfidence() {
      if (tapBpmTapTimes.length < 4 || tapBpmValue <= 0) return 'Low';
      const intervals = tapBpmTapTimes
        .slice(1)
        .map((time, index) => time - tapBpmTapTimes[index])
        .filter((delta) => delta >= 240 && delta <= 2000);
      if (intervals.length < 3) return 'Low';
      const mean = intervals.reduce((sum, value) => sum + value, 0) / intervals.length;
      const variance = intervals.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / intervals.length;
      const spread = Math.sqrt(variance);
      if (intervals.length >= 5 && spread <= 45) return 'Stable';
      if (intervals.length >= 4 && spread <= 90) return 'Settling';
      return 'Low';
    }

    function analyzerConfidenceLabel(value: number) {
      if (value >= 0.75) return 'Stable';
      if (value >= 0.45) return 'Settling';
      return 'Low';
    }

    function registerTapBpmTap() {
      const now = performance.now();
      const lastTap = tapBpmTapTimes[tapBpmTapTimes.length - 1] ?? 0;
      if (lastTap && now - lastTap > 2500) tapBpmTapTimes = [];
      tapBpmTapTimes = [...tapBpmTapTimes, now].slice(-8);
      tapBpmValue = computeTapBpmFromTimes(tapBpmTapTimes);
      if (tapBpmStatusEl) {
        const confidence = tapBpmConfidence();
        tapBpmStatusEl.textContent = tapBpmValue > 0
          ? (confidence === 'Stable'
              ? 'BPM looks stable and ready to save.'
              : confidence === 'Settling'
                ? 'Close. Tap a few more times to stabilize it.'
                : 'Keep tapping until the BPM stabilizes.')
          : 'Keep tapping until the BPM stabilizes.';
      }
      updateTapBpmUi();
    }

    function openTapBpmModal() {
      const track = activeTrack();
      if (!track) return;
      tapBpmTrackId = Number(track.id);
      if (tapBpmTrackLabelEl) {
        tapBpmTrackLabelEl.textContent = `${String(track.artist ?? 'Unknown Artist')} - ${String(track.title ?? 'Untitled')}`;
      }
      resetTapBpmState();
      const existingBpm = Number(track.effective_bpm ?? track.bpm ?? 0);
      const analyzerConfidence = Number(track.bpm_confidence ?? 0);
      if (existingBpm > 0) {
        tapBpmValue = existingBpm;
        if (tapBpmStatusEl) {
          tapBpmStatusEl.textContent = analyzerConfidence > 0
            ? `Current BPM confidence: ${analyzerConfidenceLabel(analyzerConfidence)}. You can tap a new BPM, type one manually, or use /2 or x2.`
            : 'You can tap a new BPM, type one manually, or use /2 or x2.';
        }
        if (tapBpmConfidenceEl && analyzerConfidence > 0) {
          tapBpmConfidenceEl.textContent = analyzerConfidenceLabel(analyzerConfidence);
        }
        updateTapBpmUi();
      }
      openModal(tapBpmModal);
      tapBpmManualInputEl?.focus();
      tapBpmManualInputEl?.select();
    }

    async function saveTapBpmValue() {
      if (tapBpmTrackId == null || tapBpmValue <= 0) return;
      tapBpmValue = Math.round(tapBpmValue);
      if (tapBpmStatusEl) tapBpmStatusEl.textContent = 'Saving tapped BPM…';
      if (tapBpmSaveBtn) {
        tapBpmSaveBtn.disabled = true;
        tapBpmSaveBtn.textContent = 'Saving…';
      }
      try {
        await saveBpm(tapBpmTrackId, tapBpmValue);
        const res = await fetch(`/api/tracks/${tapBpmTrackId}`);
        if (res.ok) renderDetail(await res.json());
        closeModal(tapBpmModal);
        returnToSongsPane();
        showToast(`Saved BPM ${Math.round(tapBpmValue)}.`, 'success');
      } catch {
        if (tapBpmStatusEl) tapBpmStatusEl.textContent = 'Could not save tapped BPM.';
      } finally {
        if (tapBpmSaveBtn) tapBpmSaveBtn.textContent = 'Save BPM';
        updateTapBpmUi();
      }
    }

    function spotifyRuntimeSummary() {
      const spotify = runtimeHealth?.spotify;
      return spotify && typeof spotify === 'object' ? spotify as Record<string, unknown> : null;
    }

    function spotifyRuntimeLabel() {
      const spotify = spotifyRuntimeSummary();
      if (!spotify) return 'Not configured';
      if (spotify.configured) {
        const source = String(spotify.source ?? 'saved');
        const clientId = String(spotify.client_id_masked ?? '').trim();
        return clientId ? `Configured from ${source} (${clientId})` : `Configured from ${source}`;
      }
      const missing = Array.isArray(spotify.missing)
        ? spotify.missing.filter((value): value is string => typeof value === 'string')
        : [];
      return missing.length ? `Missing ${missing.join(', ')}` : 'Not configured';
    }

    function setSpotifyUiStatus(message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      const statusEl = document.getElementById('spotify-credentials-status') as HTMLElement | null;
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.dataset.state = state;
    }

    function googleOauthRuntimeSummary() {
      const googleOauth = runtimeHealth?.google_oauth;
      return googleOauth && typeof googleOauth === 'object' ? googleOauth as Record<string, unknown> : null;
    }

    function googleOauthRuntimeLabel() {
      const googleOauth = googleOauthRuntimeSummary();
      if (!googleOauth) return 'Not configured';
      if (googleOauth.configured) {
        const source = String(googleOauth.source ?? 'saved');
        if (source === 'env') return 'Google sign-in ready.';
        const clientId = String(googleOauth.client_id_masked ?? '').trim();
        return clientId ? `Configured from ${source} (${clientId})` : `Configured from ${source}`;
      }
      const missing = Array.isArray(googleOauth.missing)
        ? googleOauth.missing.filter((value): value is string => typeof value === 'string')
        : [];
      return missing.length ? `Missing ${missing.join(', ')}` : 'Not configured';
    }

    function setGoogleOauthUiStatus(message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      const statusEl = document.getElementById('google-oauth-status') as HTMLElement | null;
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.dataset.state = state;
    }

    function googleDriveRuntimeSummary() {
      const drive = serverRuntimeSummary()?.googleDrive;
      return drive && typeof drive === 'object' ? drive as Record<string, unknown> : null;
    }

    function googleDriveRuntimeLabel() {
      const drive = googleDriveRuntimeSummary();
      const user = googleSignedInUser();
      if (!user) return 'Sign in with Google to import Google Drive audio files.';
      if (!drive?.connected) return 'Google is connected, but Drive file access has not been granted yet.';
      return `Ready to import Drive audio files for ${String(user.email ?? user.name ?? 'Google user')}.`;
    }

    function selectedGoogleDriveFolderLabel() {
      if (!selectedGoogleDriveFolders.length) return 'All audio files in Google Drive';
      return selectedGoogleDriveFolders.map((f) => f.name || 'Selected folder').join(', ');
    }

    function localSourceLabel() {
      const directory = scanDirectoryEl?.value.trim() ?? '';
      if (!directory) return '';
      return directory.split(/[\\/]/).filter(Boolean).pop() ?? directory;
    }

    function parentDirectoryFromPath(filePath: string) {
      const normalized = String(filePath ?? '').trim().replace(/[\\/]+$/, '');
      if (!normalized) return null;
      const lastSlash = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
      if (lastSlash <= 0) return null;
      return normalized.slice(0, lastSlash);
    }

    function trackTags(track: Record<string, unknown>) {
      return Array.isArray(track.custom_tags)
        ? (track.custom_tags as unknown[]).map((value) => String(value).trim()).filter(Boolean)
        : [];
    }

    function extractTagValues(track: Record<string, unknown>, prefix: string) {
      return trackTags(track)
        .filter((tag) => tag.startsWith(prefix))
        .map((tag) => tag.slice(prefix.length).trim())
        .filter(Boolean);
    }

    function collectSongsPaneSyncTargets(items: Record<string, unknown>[]) {
      const localFolders = new Map<string, SyncFolderTarget>();
      const cloudFolders = new Map<'google_drive' | 'dropbox', Map<string, SyncFolderTarget>>();
      cloudFolders.set('google_drive', new Map<string, SyncFolderTarget>());
      cloudFolders.set('dropbox', new Map<string, SyncFolderTarget>());

      for (const track of items) {
        const path = String(track.path ?? '').trim();
        if (!path) continue;
        if (path.startsWith('gdrive:')) {
          const folderIds = extractTagValues(track, 'gdrive-folder:');
          const folderNames = extractTagValues(track, 'gdrive-folder-name:');
          const fallbackFolders = folderIds.length ? [] : selectedGoogleDriveFolders;
          const bucket = cloudFolders.get('google_drive')!;
          for (const folder of (folderIds.length ? folderIds.map((folderId, index) => ({ id: folderId, name: folderNames[index] ?? folderNames[0] ?? 'Google Drive folder' })) : fallbackFolders.map((folder) => ({ id: folder.id, name: folder.name || 'Google Drive folder' })))) {
            const folderId = String(folder.id ?? '').trim();
            const folderName = String(folder.name ?? '').trim() || 'Google Drive folder';
            if (!folderId || bucket.has(folderId)) continue;
            bucket.set(folderId, {
              kind: 'google_drive',
              folderId,
              folderName,
            });
          }
          continue;
        }
        if (path.startsWith('dropbox:')) {
          const folderIds = extractTagValues(track, 'dropbox-folder:');
          const folderNames = extractTagValues(track, 'dropbox-folder-name:');
          const fallbackFolders = folderIds.length ? [] : selectedCloudImportFolders.dropbox;
          const bucket = cloudFolders.get('dropbox')!;
          for (const folder of (folderIds.length ? folderIds.map((folderId, index) => ({ id: folderId, name: folderNames[index] ?? folderNames[0] ?? 'Dropbox folder' })) : fallbackFolders.map((folder) => ({ id: folder.id, name: folder.name || 'Dropbox folder' })))) {
            const folderId = String(folder.id ?? '').trim();
            const folderName = String(folder.name ?? '').trim() || 'Dropbox folder';
            if (bucket.has(folderId)) continue;
            bucket.set(folderId, {
              kind: 'dropbox',
              folderId,
              folderName,
            });
          }
          continue;
        }

        const directory = parentDirectoryFromPath(path);
        if (!directory || localFolders.has(directory)) continue;
        localFolders.set(directory, {
          kind: 'local',
          directory,
          folderName: directory.split(/[\\/]/).filter(Boolean).pop() ?? directory,
        });
      }

      return {
        local: [...localFolders.values()],
        google_drive: [...cloudFolders.get('google_drive')!.values()],
        dropbox: [...cloudFolders.get('dropbox')!.values()],
      };
    }

    function formatSyncTargetsSummary(targets: ReturnType<typeof collectSongsPaneSyncTargets>) {
      return [
        targets.local.length ? `${targets.local.length} local` : '',
        targets.google_drive.length ? `${targets.google_drive.length} Google Drive` : '',
        targets.dropbox.length ? `${targets.dropbox.length} Dropbox` : '',
      ].filter(Boolean).join(', ');
    }

    function syncSelectedSourceIndicator() {
      if (!selectedSourceIndicatorEl) return;
      if (!selectedSourceIndicatorVisible) {
        selectedSourceIndicatorEl.hidden = true;
        selectedSourceIndicatorEl.removeAttribute('data-source');
        selectedSourceIndicatorEl.textContent = '';
        return;
      }
      const actionLabel = addMusicStartLabel();
      const renderSelectedSourceIndicator = (
        sourceKind: 'local' | 'google_drive' | 'dropbox',
        sourceName: string,
        sourceLabel: string,
        message: string,
      ) => {
        if (dismissedSelectedSourceIndicatorLabel === message) {
          selectedSourceIndicatorEl.hidden = true;
          selectedSourceIndicatorEl.removeAttribute('data-source');
          selectedSourceIndicatorEl.textContent = '';
          return;
        }
        selectedSourceIndicatorEl.hidden = false;
        selectedSourceIndicatorEl.dataset.source = sourceKind;
        selectedSourceIndicatorEl.innerHTML = `
          <span class="selected-source-label">Selected source</span>
          <strong>${esc(sourceName)}</strong>
          <span>${esc(sourceLabel)}</span>
          <em>${esc(message)}</em>
          <button type="button" class="selected-source-dismiss" id="selected-source-dismiss-btn" aria-label="Dismiss selected source banner">Dismiss</button>
        `;
      };
      if (scanSourceMode === 'google_drive') {
        renderSelectedSourceIndicator(
          'google_drive',
          'Google Drive',
          selectedGoogleDriveFolderLabel(),
          `Press ${actionLabel} to add tracks.`,
        );
        return;
      }
      if (scanSourceMode === 'dropbox') {
        const selected = selectedCloudImportFolders[scanSourceMode][0] ?? null;
        renderSelectedSourceIndicator(
          scanSourceMode,
          cloudProviderLabel(scanSourceMode),
          selected?.name || `All audio files in ${cloudProviderLabel(scanSourceMode)}`,
          `Press ${actionLabel} to add tracks.`,
        );
        return;
      }
      const label = localSourceLabel();
      if (!label) {
        selectedSourceIndicatorEl.hidden = true;
        selectedSourceIndicatorEl.removeAttribute('data-source');
        selectedSourceIndicatorEl.textContent = '';
        dismissedSelectedSourceIndicatorLabel = '';
        return;
      }
      renderSelectedSourceIndicator(
        'local',
        'This Mac',
        label,
        `Press ${actionLabel} to scan this folder.`,
      );
    }

    function addMusicStartLabel() {
      if (scanCancelInFlight || isLocalScanActive() || googleDriveImportBusy || folderSyncBusy || activeCloudImportProvider != null) {
        return 'Stop Scan';
      }
      if (scanSourceMode === 'google_drive') return 'Import from Google Drive';
      if (scanSourceMode === 'dropbox') return 'Import from Dropbox';
      return 'Start Scan';
    }

    function isScanActionBusy() {
      return googleDriveImportBusy || folderSyncBusy || scanCancelInFlight || activeCloudImportProvider != null;
    }

    function hasActiveScanOrImport() {
      return isScanActionBusy() || isLocalScanActive();
    }

    function isLocalScanActive() {
      return scanSourceMode === 'local' && (activeScanStatus === 'queued' || activeScanStatus === 'running');
    }

    function isAbortError(error: unknown) {
      return Boolean(
        error && typeof error === 'object'
          && ('name' in error || 'code' in error)
          && (
            String((error as { name?: unknown }).name ?? '') === 'AbortError'
            || String((error as { code?: unknown }).code ?? '') === 'ABORT_ERR'
          ),
      );
    }

    async function cancelActiveCloudImport(provider: CloudImportProvider) {
      const controller = cloudImportAbortControllers[provider];
      if (!controller) return;
      controller.abort();
      cloudImportAbortControllers[provider] = null;
      if (activeCloudImportProvider === provider) {
        activeCloudImportProvider = null;
      }
      stopCloudImportProgressPolling(provider);
      setScanProgressSource('Local scan');
      setScanStatus(`${cloudProviderLabel(provider)} import cancelled`, 'error');
      setScanProgress(0, 0, 'Import cancelled');
      showToast(`${cloudProviderLabel(provider)} import stopped.`, 'warning');
      showProgressToast(cloudImportToastKey(provider), `${cloudProviderLabel(provider)} import stopped.`, 'warning', true);
    }

    async function cancelActiveScanOrImport() {
      if (scanCancelInFlight) return;
      if (isLocalScanActive()) {
        await cancelActiveLocalScan();
        return;
      }
      if (googleDriveImportBusy && googleDriveImportAbortController) {
        googleDriveImportAbortController.abort();
        googleDriveImportAbortController = null;
        stopGoogleDriveImportProgressPolling();
        googleDriveImportBusy = false;
        setGoogleDriveImportStatus('Google Drive import cancelled.', 'error');
        setGoogleDriveImportStageState({
          stage: 'error',
          label: 'Import cancelled',
          detail: 'The Google Drive import was stopped.',
          current: 0,
          total: 0,
          meta: 'The import stopped before completion',
        });
        setScanStatus('Google Drive import cancelled', 'error');
        setScanProgress(0, 0, 'Import cancelled');
        showToast('Google Drive import stopped.', 'warning');
        showProgressToast('google-drive-import-progress', 'Google Drive import stopped.', 'warning', true);
        syncAddMusicUi();
        return;
      }
      if (activeCloudImportProvider != null) {
        await cancelActiveCloudImport(activeCloudImportProvider);
        return;
      }
    }

    async function waitForScanOrImportIdle(timeoutMs = 15000) {
      const startedAt = Date.now();
      while (hasActiveScanOrImport()) {
        if (Date.now() - startedAt >= timeoutMs) {
          break;
        }
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 100);
        });
      }
    }

    function isGoogleDriveTrackPath(path: string) {
      return String(path ?? '').trim().startsWith('gdrive:');
    }

    async function cancelActiveLocalScan() {
      if (!activeScanJobId || !isLocalScanActive()) return;
      if (scanCancelInFlight) return;
      scanCancelInFlight = true;
      syncAddMusicUi();
      try {
        const response = await fetch(`/api/scan/${activeScanJobId}`, { method: 'DELETE' });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) {
          throw new Error(String(payload.error ?? `Failed to stop scan (${response.status})`));
        }
        activeScanStatus = 'cancelled';
        activeScanJobId = null;
        frozenTrackIdsDuringScan = null;
        ensureBackgroundRefreshLoop();
        stopStreamingScanJob();
        setScanStatus('Scan cancelled', 'error');
        showToast('Scan stopped.', 'warning');
        showProgressToast('local-scan-progress', 'Scan stopped.', 'warning', true);
        await loadScanHistory();
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Could not stop scan.', 'error');
      } finally {
        scanCancelInFlight = false;
        syncAddMusicUi();
      }
    }

    function syncAddMusicUi() {
      const chooseLabel = 'Add Music';
      const scanBusy = isScanActionBusy();
      const canCancelScan = isLocalScanActive() || googleDriveImportBusy || folderSyncBusy || activeCloudImportProvider != null;
      const syncTargets = collectSongsPaneSyncTargets(visibleTracksOrdered());
      const syncSummary = formatSyncTargetsSummary(syncTargets);
      const busyTitle = scanCancelInFlight
        ? 'Stopping the current scan...'
        : canCancelScan
        ? 'A scan or import is already running.'
        : '';
      if (quickChooseFolderBtn) quickChooseFolderBtn.textContent = chooseLabel;
      if (quickStartScanBtn) {
        quickStartScanBtn.textContent = addMusicStartLabel();
        quickStartScanBtn.disabled = scanCancelInFlight || (scanBusy && !canCancelScan);
        quickStartScanBtn.title = scanCancelInFlight
          ? busyTitle
          : canCancelScan
            ? 'Stop the current scan or import.'
            : '';
      }
      syncSelectedSourceIndicator();
      for (const id of ['empty-choose-folder-btn', 'list-empty-choose-folder-btn']) {
        const button = document.getElementById(id) as HTMLButtonElement | null;
        if (button) button.textContent = chooseLabel;
      }
      for (const id of ['empty-start-scan-btn', 'list-empty-start-scan-btn', 'startup-empty-start-scan-btn']) {
        const button = document.getElementById(id) as HTMLButtonElement | null;
        if (button) {
          button.textContent = addMusicStartLabel();
          button.disabled = scanCancelInFlight || (scanBusy && !canCancelScan);
          button.title = scanCancelInFlight
            ? busyTitle
            : canCancelScan
              ? 'Stop the current scan or import.'
              : '';
        }
      }
      if (syncFoldersBtn) {
        syncFoldersBtn.disabled = folderSyncBusy;
        syncFoldersBtn.textContent = folderSyncBusy ? 'Syncing…' : 'Sync Folders';
        syncFoldersBtn.title = folderSyncBusy
          ? 'Syncing folders already represented in the songs pane.'
          : syncSummary
            ? `Rescan ${syncSummary} folders from the songs pane.`
            : 'Rescan folders already represented in the songs pane.';
      }
      const googleDriveBtn = document.getElementById('add-music-source-google-drive-btn') as HTMLButtonElement | null;
      const googleDriveCopy = googleDriveBtn?.querySelector('.add-music-source-option-copy span') as HTMLElement | null;
      const googleDriveSummary = googleDriveRuntimeSummary();
      const googleDriveConnected = Boolean(googleDriveSummary?.connected);
      const googleAuthConfigured = Boolean(
        runtimeHealth?.server && typeof runtimeHealth.server === 'object'
          ? (runtimeHealth.server as Record<string, unknown>).googleAuthConfigured
          : null,
      );
      if (googleDriveBtn) {
        googleDriveBtn.dataset.locked = googleDriveConnected ? 'false' : 'true';
        googleDriveBtn.disabled = !googleDriveConnected;
        googleDriveBtn.setAttribute('aria-disabled', googleDriveConnected ? 'false' : 'true');
        googleDriveBtn.title = googleDriveConnected
          ? 'Browse Google Drive music'
          : googleDriveFeatureStatusLabel();
        const shell = googleDriveBtn.closest('.add-music-source-option-shell') as HTMLElement | null;
        if (shell) {
          shell.dataset.connected = googleDriveConnected ? 'true' : 'false';
          shell.classList.toggle('is-connected', googleDriveConnected);
          shell.classList.toggle('is-locked', !googleDriveConnected);
        }
      }
      if (googleDriveCopy) {
        googleDriveCopy.textContent = googleDriveConnected
          ? 'Browse a Drive folder and import its audio metadata with read-only access.'
          : googleDriveFeatureStatusLabel();
      }
      const googleAuthBtn = document.getElementById('add-music-source-google-auth-btn') as HTMLButtonElement | null;
      if (googleAuthBtn) {
        googleAuthBtn.disabled = googleDriveConnected ? true : !googleAuthConfigured;
        googleAuthBtn.textContent = googleDriveConnected
          ? 'Google connected'
          : googleAuthConfigured
            ? 'Sign in with Google'
            : 'Google sign-in unavailable';
      }
      const provider = 'dropbox' as const;
      const button = document.getElementById(`add-music-source-${provider}-btn`) as HTMLButtonElement | null;
      const authButton = document.getElementById(`add-music-source-${provider}-auth-btn`) as HTMLButtonElement | null;
      const copy = button?.querySelector('.add-music-source-option-copy span') as HTMLElement | null;
      const configured = cloudProviderConfigured(provider);
      const connected = cloudProviderConnected(provider);
      if (button) {
        button.dataset.locked = connected ? 'false' : 'true';
        button.disabled = !connected;
        button.setAttribute('aria-disabled', connected ? 'false' : 'true');
        button.title = connected
          ? `Browse ${cloudProviderLabel(provider)} folders`
          : `Configure ${cloudProviderLabel(provider)} credentials in GitHub Actions to enable this source.`;
        const shell = button.closest('.add-music-source-option-shell') as HTMLElement | null;
        if (shell) {
          shell.dataset.connected = connected ? 'true' : 'false';
          shell.classList.toggle('is-connected', connected);
          shell.classList.toggle('is-locked', !connected);
        }
      }
      if (copy) {
        copy.textContent = connected
          ? `Browse a folder and import audio from ${cloudProviderLabel(provider)}.`
          : configured
            ? `${cloudProviderLabel(provider)} is authenticated. Reopen Add Music if needed.`
            : `Configure ${cloudProviderLabel(provider)} credentials in GitHub Actions to enable this source.`;
      }
      if (authButton) {
        authButton.disabled = connected ? true : !configured;
        authButton.textContent = connected
          ? `${cloudProviderLabel(provider)} connected`
          : configured
            ? `Sign in with ${cloudProviderLabel(provider)}`
            : `${cloudProviderLabel(provider)} not configured`;
      }
      syncSongsFetchIndicator();
    }

    function syncSongsFetchIndicator() {
      if (!songsFetchIndicatorEl) return;
      const active = isLocalScanActive();
      songsFetchIndicatorEl.hidden = !active;
      songsFetchIndicatorEl.setAttribute('aria-hidden', active ? 'false' : 'true');
    }

    function setGoogleDriveImportStatus(message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      googleDriveImportStatusMessage = message;
      googleDriveImportStatusState = state;
      const statusEl = document.getElementById('google-drive-import-status') as HTMLElement | null;
      if (statusEl) {
        statusEl.textContent = message;
        statusEl.dataset.state = state;
      }
      const bannerStatusEl = document.getElementById('google-drive-import-banner-status') as HTMLElement | null;
      if (bannerStatusEl) {
        bannerStatusEl.textContent = message;
        bannerStatusEl.dataset.state = state;
      }
    }

    function setGoogleDriveImportStageState(input: {
      stage: GoogleDriveImportStage;
      label: string;
      detail: string;
      current?: number;
      total?: number;
      meta?: string;
    }) {
      googleDriveImportStage = input.stage;
      googleDriveImportStageLabel = input.label;
      googleDriveImportStageDetail = input.detail;
      googleDriveImportStageCurrent = Math.max(0, Number(input.current ?? googleDriveImportStageCurrent) || 0);
      googleDriveImportStageTotal = Math.max(0, Number(input.total ?? googleDriveImportStageTotal) || 0);
      googleDriveImportStageMeta = input.meta ?? googleDriveImportStageMeta;
      syncGoogleDriveImportProgressUi();
    }

    function resetGoogleDriveImportStageState() {
      googleDriveImportStage = 'idle';
      googleDriveImportStageLabel = 'Ready to import';
      googleDriveImportStageDetail = 'Choose a Drive scope and start the import.';
      googleDriveImportStageCurrent = 0;
      googleDriveImportStageTotal = 0;
      googleDriveImportStageMeta = 'No import running';
      googleDriveImportScopeLabel = 'All audio files in Google Drive';
      googleDriveImportFailedCount = 0;
      googleDriveImportStatusMessage = 'Ready to import.';
      googleDriveImportStatusState = 'idle';
      syncGoogleDriveImportProgressUi();
    }

    function syncGoogleDriveImportProgressUi() {
      const { recognized, pending, failed } = googleDriveRecognitionSummary();
      const recognitionLabel = failed > 0
        ? `${recognized} recognized · ${pending} pending · ${failed} failed`
        : `${recognized} recognized · ${pending} pending`;
      const cardEl = document.getElementById('google-drive-import-progress-card') as HTMLElement | null;
      const labelEl = document.getElementById('google-drive-import-stage-label') as HTMLElement | null;
      const detailEl = document.getElementById('google-drive-import-stage-detail') as HTMLElement | null;
      const metaEl = document.getElementById('google-drive-import-stage-meta') as HTMLElement | null;
      const barEl = document.getElementById('google-drive-import-stage-bar') as HTMLElement | null;
      const countEl = document.getElementById('google-drive-import-stage-count') as HTMLElement | null;
      const scopeEl = document.getElementById('google-drive-import-stage-scope') as HTMLElement | null;
      const modeEl = document.getElementById('google-drive-import-stage-mode') as HTMLElement | null;
      const stageBadgeEl = document.getElementById('google-drive-import-stage-badge') as HTMLElement | null;
      const headerStripEl = document.getElementById('google-drive-import-header-strip') as HTMLElement | null;
      const headerStageEl = document.getElementById('google-drive-import-header-stage') as HTMLElement | null;
      const headerDetailEl = document.getElementById('google-drive-import-header-detail') as HTMLElement | null;
      const headerCountEl = document.getElementById('google-drive-import-header-count') as HTMLElement | null;
      const headerBarEl = document.getElementById('google-drive-import-header-bar') as HTMLElement | null;
      const bannerEl = document.getElementById('google-drive-import-banner') as HTMLDetailsElement | null;
      const bannerLabelEl = document.getElementById('google-drive-import-banner-label') as HTMLElement | null;
      const bannerDetailEl = document.getElementById('google-drive-import-banner-detail') as HTMLElement | null;
      const bannerCountEl = document.getElementById('google-drive-import-banner-count') as HTMLElement | null;
      const bannerRecognitionEl = document.getElementById('google-drive-import-banner-recognition') as HTMLElement | null;
      const bannerBarEl = document.getElementById('google-drive-import-banner-bar') as HTMLElement | null;
      const bannerStageEl = document.getElementById('google-drive-import-banner-stage') as HTMLElement | null;
      const bannerStageMetaEl = document.getElementById('google-drive-import-banner-stage-meta') as HTMLElement | null;
      const bannerScopeEl = document.getElementById('google-drive-import-banner-scope') as HTMLElement | null;
      const bannerProgressEl = document.getElementById('google-drive-import-banner-progress') as HTMLElement | null;
      const bannerRecognitionDetailEl = document.getElementById('google-drive-import-banner-recognition-detail') as HTMLElement | null;
      if (cardEl) cardEl.dataset.state = googleDriveImportStage;
      if (labelEl) labelEl.textContent = googleDriveImportStageLabel;
      if (detailEl) detailEl.textContent = googleDriveImportStageDetail;
      if (metaEl) metaEl.textContent = googleDriveImportStageMeta;
      if (scopeEl) scopeEl.textContent = googleDriveImportScopeLabel;
      if (modeEl) {
        modeEl.textContent = googleDriveImportStageTotal > 0
          ? 'Measured progress'
          : googleDriveImportBusy
            ? 'Stage progress'
            : 'Waiting';
      }
      if (stageBadgeEl) stageBadgeEl.textContent = googleDriveImportStageLabel;
      const percent = googleDriveImportStageTotal > 0
        ? Math.min(100, (googleDriveImportStageCurrent / Math.max(1, googleDriveImportStageTotal)) * 100)
        : googleDriveImportBusy
          ? 100
          : 0;
      if (headerStripEl) headerStripEl.hidden = !googleDriveImportBusy;
      if (headerStageEl) headerStageEl.textContent = googleDriveImportStageLabel;
      if (headerDetailEl) headerDetailEl.textContent = googleDriveImportStageDetail;
      if (headerCountEl) {
        headerCountEl.textContent = googleDriveImportStageTotal > 0
          ? `${googleDriveImportStageCurrent} / ${googleDriveImportStageTotal}`
          : googleDriveImportBusy
            ? 'Working…'
            : '--';
      }
      if (headerBarEl) {
        headerBarEl.style.width = `${percent}%`;
        headerBarEl.dataset.indeterminate = googleDriveImportStageTotal > 0 ? 'false' : (googleDriveImportBusy ? 'true' : 'false');
      }
      if (barEl) {
        barEl.style.width = `${percent}%`;
        barEl.dataset.indeterminate = googleDriveImportStageTotal > 0 ? 'false' : (googleDriveImportBusy ? 'true' : 'false');
      }
      if (countEl) {
        countEl.textContent = googleDriveImportStageTotal > 0
          ? `${googleDriveImportStageCurrent} / ${googleDriveImportStageTotal}`
          : googleDriveImportBusy
            ? 'Working…'
            : '--';
      }
      if (bannerEl) {
        bannerEl.hidden = googleDriveImportStage === 'idle' && !googleDriveImportBusy;
        bannerEl.dataset.state = googleDriveImportStage;
      }
      if (bannerLabelEl) bannerLabelEl.textContent = googleDriveImportStageLabel;
      if (bannerDetailEl) bannerDetailEl.textContent = googleDriveImportStageDetail;
      if (bannerCountEl) {
        bannerCountEl.textContent = googleDriveImportStageTotal > 0
          ? `${googleDriveImportStageCurrent} / ${googleDriveImportStageTotal}`
          : googleDriveImportBusy
            ? 'Working…'
            : '--';
      }
      if (bannerRecognitionEl) bannerRecognitionEl.textContent = recognitionLabel;
      if (bannerStageEl) bannerStageEl.textContent = googleDriveImportStageLabel;
      if (bannerStageMetaEl) bannerStageMetaEl.textContent = googleDriveImportStageMeta;
      if (bannerScopeEl) bannerScopeEl.textContent = googleDriveImportScopeLabel;
      if (bannerProgressEl) {
        bannerProgressEl.textContent = googleDriveImportStageTotal > 0
          ? `${googleDriveImportStageCurrent} / ${googleDriveImportStageTotal}`
          : googleDriveImportBusy
            ? 'Working…'
            : '--';
      }
      if (bannerRecognitionDetailEl) bannerRecognitionDetailEl.textContent = recognitionLabel;
      if (bannerBarEl) {
        bannerBarEl.style.width = `${percent}%`;
        bannerBarEl.dataset.indeterminate = googleDriveImportStageTotal > 0 ? 'false' : (googleDriveImportBusy ? 'true' : 'false');
      }
    }

    function cloudImportToastKey(_provider: CloudImportProvider): 'dropbox-import-progress' {
      return 'dropbox-import-progress';
    }

    function setCloudImportStatus(provider: CloudImportProvider, message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      const next = cloudImportState[provider];
      next.statusMessage = message;
      next.statusState = state;
      const statusEl = document.getElementById(`${provider}-oauth-status`) as HTMLElement | null;
      if (statusEl) {
        statusEl.textContent = message;
        statusEl.dataset.state = state;
      }
      if (activeCloudImportProvider === provider || cloudImportProgressTimers[provider] != null) {
        syncCloudImportProgressUi(provider);
      }
    }

    function setCloudImportStageState(provider: CloudImportProvider, input: {
      stage: CloudImportStage;
      label: string;
      detail: string;
      current?: number;
      total?: number;
      meta?: string;
      scopeLabel?: string;
      busy?: boolean;
    }) {
      const state = cloudImportState[provider];
      state.stage = input.stage;
      state.label = input.label;
      state.detail = input.detail;
      state.current = Math.max(0, Number(input.current ?? state.current) || 0);
      state.total = Math.max(0, Number(input.total ?? state.total) || 0);
      state.meta = input.meta ?? state.meta;
      state.scopeLabel = input.scopeLabel ?? state.scopeLabel;
      state.busy = input.busy ?? (input.stage !== 'idle' && input.stage !== 'complete' && input.stage !== 'error');
      syncCloudImportProgressUi(provider);
    }

    function resetCloudImportStageState(provider: CloudImportProvider) {
      const state = cloudImportState[provider];
      state.stage = 'idle';
      state.label = 'Ready to import';
      state.detail = 'Sign in and choose a Dropbox source.';
      state.current = 0;
      state.total = 0;
      state.meta = 'No import running';
      state.busy = false;
      state.scopeLabel = 'All audio files in Dropbox';
      state.statusMessage = 'Ready to import.';
      state.statusState = 'idle';
      state.toastSignature = '';
      state.uiSignature = '';
      state.metadataActivityTimestamp = '';
      syncCloudImportProgressUi(provider);
    }

    function syncCloudImportProgressUi(provider: CloudImportProvider) {
      const state = cloudImportState[provider];
      const active = activeCloudImportProvider === provider || cloudImportProgressTimers[provider] != null;
      const progressCardEl = document.getElementById(`${provider}-import-progress-card`) as HTMLElement | null;
      const labelEl = document.getElementById(`${provider}-import-stage-label`) as HTMLElement | null;
      const detailEl = document.getElementById(`${provider}-import-stage-detail`) as HTMLElement | null;
      const metaEl = document.getElementById(`${provider}-import-stage-meta`) as HTMLElement | null;
      const barEl = document.getElementById(`${provider}-import-stage-bar`) as HTMLElement | null;
      const countEl = document.getElementById(`${provider}-import-stage-count`) as HTMLElement | null;
      const scopeEl = document.getElementById(`${provider}-import-stage-scope`) as HTMLElement | null;
      const modeEl = document.getElementById(`${provider}-import-stage-mode`) as HTMLElement | null;
      const stageBadgeEl = document.getElementById(`${provider}-import-stage-badge`) as HTMLElement | null;
      const progress = state.total > 0
        ? Math.min(100, (state.current / Math.max(1, state.total)) * 100)
        : state.busy
          ? 100
          : 0;
      if (progressCardEl) {
        progressCardEl.dataset.state = state.stage;
        progressCardEl.hidden = state.stage === 'idle' && !state.busy;
      }
      if (labelEl) labelEl.textContent = state.label;
      if (detailEl) detailEl.textContent = state.detail;
      if (metaEl) metaEl.textContent = state.meta;
      if (scopeEl) scopeEl.textContent = state.scopeLabel;
      if (modeEl) {
        modeEl.textContent = state.total > 0
          ? 'Measured progress'
          : state.busy
            ? 'Stage progress'
            : 'Waiting';
      }
      if (stageBadgeEl) stageBadgeEl.textContent = state.label;
      if (countEl) {
        countEl.textContent = state.total > 0
          ? `${state.current} / ${state.total}`
          : state.busy
            ? 'Working…'
            : '--';
      }
      if (barEl) {
        barEl.style.width = `${progress}%`;
        barEl.dataset.indeterminate = state.total > 0 ? 'false' : (state.busy ? 'true' : 'false');
      }
      if (active && activeCloudImportProvider === provider) {
        setScanProgressSource(`${cloudProviderLabel(provider)} import`);
        setScanStatus(state.statusMessage, state.statusState === 'saving' ? 'running' : state.statusState);
        setScanProgress(state.current, state.total, state.scopeLabel);
      }
    }

    function isCloudImportToastEvent(provider: CloudImportProvider, event: string) {
      return ['started', 'local_import_completed', 'progress', 'local_metadata_failed', 'completed'].includes(event);
    }

    async function pollCloudImportProgress(provider: CloudImportProvider) {
      if (cloudImportProgressTimers[provider] == null) return;
      try {
        const response = await fetch('/api/logs/client?limit=120');
        if (!response.ok) return;
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        const entries = Array.isArray(payload.entries) ? payload.entries as Record<string, unknown>[] : [];
        const category = `cloud-import-${provider}`;
        const latest = entries
          .filter((entry) => String(entry.category ?? '') === category)
          .sort((a, b) => Date.parse(String(b.timestamp ?? '')) - Date.parse(String(a.timestamp ?? '')))
          [0];
        if (!latest) return;
        const signature = JSON.stringify([
          String(latest.timestamp ?? ''),
          String(latest.level ?? 'info'),
          String(latest.message ?? ''),
        ]);
        const state = cloudImportState[provider];
        if (signature !== state.uiSignature) {
          state.uiSignature = signature;
          const context = latest.context && typeof latest.context === 'object'
            ? latest.context as Record<string, unknown>
            : {};
          const event = String(context.event ?? '').trim();
          const message = String(latest.message ?? `${cloudProviderLabel(provider)} import in progress.`);
          const level = String(latest.level ?? 'info');
          const statusState = level === 'error' ? 'error' : level === 'success' ? 'success' : 'saving';
          const toastTone = level === 'error' ? 'error' : level === 'warning' ? 'warning' : level === 'success' ? 'success' : 'info';
          setCloudImportStatus(provider, message, statusState);
          if (event === 'started') {
            const maxFiles = Number(context.maxFiles ?? 0);
            const fileCount = Number(context.fileCount ?? 0);
            setCloudImportStageState(provider, {
              stage: 'discovering',
              label: `Starting ${cloudProviderLabel(provider)} import`,
              detail: String(context.folderName ?? context.folderId ?? 'All audio files'),
              current: 0,
              total: Math.max(maxFiles, fileCount),
              meta: maxFiles > 0
                ? `Connecting to ${cloudProviderLabel(provider)} and enumerating up to ${maxFiles} audio files`
                : `Connecting to ${cloudProviderLabel(provider)} and enumerating audio files`,
              scopeLabel: String(context.folderName ?? context.folderId ?? state.scopeLabel),
              busy: true,
            });
          } else if (event === 'local_import_completed') {
            setCloudImportStageState(provider, {
              stage: 'importing',
              label: `Saving ${cloudProviderLabel(provider)} entries locally`,
              detail: `${Number(context.imported ?? 0)} added, ${Number(context.updated ?? 0)} updated`,
              current: Number(context.total ?? 0),
              total: Number(context.total ?? 0),
              meta: `${Number(context.total ?? 0)} files prepared in the app database`,
              busy: true,
            });
          } else if (event === 'progress') {
            setCloudImportStageState(provider, {
              stage: state.stage === 'importing' ? 'importing' : 'enriching',
              label: state.stage === 'importing'
                ? `Saving ${cloudProviderLabel(provider)} entries locally`
                : `Reading embedded metadata`,
              detail: `${Number(context.processed ?? 0)} of ${Number(context.total ?? 0)} files`,
              current: Number(context.processed ?? 0),
              total: Number(context.total ?? 0),
              meta: `${Math.max(0, Number(context.total ?? 0) - Number(context.processed ?? 0))} remaining · Activity tab has details`,
              busy: true,
            });
          } else if (event === 'local_metadata_failed') {
            const processed = Number(context.processed ?? context.index ?? 0);
            const total = Number(context.total ?? 0);
            setCloudImportStageState(provider, {
              stage: 'enriching',
              label: 'Reading embedded metadata',
              detail: `${processed} of ${total} files`,
              current: processed,
              total,
              meta: `Embedded metadata failures are logged in Activity`,
              busy: true,
            });
          } else if (event === 'completed') {
            setCloudImportStageState(provider, {
              stage: 'complete',
              label: `${cloudProviderLabel(provider)} import complete`,
              detail: `${Number(context.enriched ?? 0)} enriched, ${Number(context.failed ?? 0)} failed`,
              current: Number(context.tracksReceived ?? context.imported ?? 0),
              total: Number(context.tracksReceived ?? context.imported ?? 0),
              meta: 'Import pipeline finished',
              busy: false,
            });
          }
          if (preferences.scanProgressToasts && signature !== state.toastSignature && isCloudImportToastEvent(provider, event)) {
            state.toastSignature = signature;
            showProgressToast(cloudImportToastKey(provider), message, toastTone, toastTone === 'success');
          }
        }
      } catch {
        // Ignore progress polling failures.
      }
    }

    function stopCloudImportProgressPolling(provider: CloudImportProvider) {
      const timer = cloudImportProgressTimers[provider];
      if (timer) {
        window.clearInterval(timer);
        delete cloudImportProgressTimers[provider];
      }
      if (activeCloudImportProvider === provider) {
        activeCloudImportProvider = null;
      }
      resetCloudImportStageState(provider);
      setScanProgressSource('Local scan');
      setScanStatus('Idle');
      setScanProgress(0, 0, 'No scan in progress');
      removeToastByKey(cloudImportToastKey(provider));
    }

    function startCloudImportProgressPolling(provider: CloudImportProvider) {
      const state = cloudImportState[provider];
      const timer = cloudImportProgressTimers[provider];
      if (timer) {
        window.clearInterval(timer);
        delete cloudImportProgressTimers[provider];
      }
      removeToastByKey(cloudImportToastKey(provider));
      if (preferences.scanProgressToasts) {
        showProgressToast(cloudImportToastKey(provider), `${cloudProviderLabel(provider)} import started · ${state.scopeLabel}`, 'info', false);
      }
      activeCloudImportProvider = provider;
      cloudImportProgressTimers[provider] = window.setInterval(() => {
        void pollCloudImportProgress(provider);
      }, 1000);
      void pollCloudImportProgress(provider);
    }

    function setGoogleDriveFolderStatus(message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      const statusEl = document.getElementById('google-drive-folder-status') as HTMLElement | null;
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.dataset.state = state;
    }

    function serverRuntimeSummary() {
      const server = runtimeHealth?.server;
      return server && typeof server === 'object' ? server as Record<string, unknown> : null;
    }

    function scanProfileRuntimeSummary() {
      const profile = runtimeHealth?.scan_profile;
      return profile && typeof profile === 'object' ? profile as Record<string, unknown> : null;
    }

    function scanProfileRuntimeLabel() {
      const profile = scanProfileRuntimeSummary();
      if (!profile) return 'Loading scan profile…';
      const selected = String(profile.selected_mode ?? 'auto');
      const effective = String(profile.effective_mode ?? 'low');
      const detected = String(profile.detected_mode ?? effective);
      const model = String(profile.model ?? profile.machine ?? 'this Mac').trim();
      const analysisWorkers = Number(profile.analysis_workers ?? 0);
      const scanConcurrency = Number(profile.scan_concurrency ?? 0);
      const artworkWorkers = Number(profile.artwork_workers ?? 0);
      const batchSize = Number(profile.db_commit_batch_size ?? 0);
      const modeLabel = selected === 'auto'
        ? `Auto → ${effective === 'high' ? 'High' : 'Low'}`
        : (selected === 'high' ? 'High' : 'Low');
      const detectionLabel = selected === 'auto' ? ` · detected ${detected} on ${model}` : '';
      return `${modeLabel}${detectionLabel} · ${analysisWorkers}/${scanConcurrency}/${artworkWorkers} workers · batch ${batchSize}`;
    }

    function setScanProfileUiStatus(message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      const statusEl = document.getElementById('scan-profile-status') as HTMLElement | null;
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.dataset.state = state;
    }

    function serverRuntimeLabel() {
      const server = serverRuntimeSummary();
      if (!server) return 'Not configured';
      const user = server.user && typeof server.user === 'object' ? server.user as Record<string, unknown> : null;
      const signedIn = user?.type === 'google';
      const url = String(server.activeUrl ?? '').trim();
      const mode = server.localDebug ? 'Local debug' : 'Production';
      return `${mode}${url ? ` · ${url}` : ''} · ${signedIn ? `Google: ${String(user?.email ?? user?.name ?? 'connected')}` : 'Anonymous uploads only'}`;
    }

    function setServerUiStatus(message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      const statusEl = document.getElementById('server-sync-status') as HTMLElement | null;
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.dataset.state = state;
    }

    function hasDismissedGoogleAuthUpsell() {
      try {
        return localStorage.getItem(googleAuthUpsellDismissedKey) === '1';
      } catch {
        return true;
      }
    }

    function dismissGoogleAuthUpsell() {
      try {
        localStorage.setItem(googleAuthUpsellDismissedKey, '1');
      } catch {
        // ignore local storage failures
      }
      closeModal(googleAuthUpsellModal);
    }

    function googleSignedInUser() {
      const server = serverRuntimeSummary();
      const user = server?.user && typeof server.user === 'object' ? server.user as Record<string, unknown> : null;
      return user?.type === 'google' ? user : null;
    }

    function hasServerEntitlement(capability: string) {
      if (isDebugFlavor) return true;
      return serverEntitlements.has(capability);
    }

    function canUseGoogleDriveFeature() {
      return hasServerEntitlement('google_drive');
    }

    function googleDriveFeatureStatusLabel() {
      if (isDebugFlavor) return 'Available in debug build.';
      if (canUseGoogleDriveFeature()) return 'Google Drive import is available.';
      if (googleSignedInUser()) return 'Google Drive import requires a Pro account. Visit djassist.xyz/pro to upgrade.';
      return 'Sign in with Google to check whether your account has Google Drive access.';
    }

    async function openProUpgradePage() {
      const desktopApi = (window as Window & {
        djAssistDesktop?: {
          openExternal?: (url: string) => Promise<boolean>;
        };
      }).djAssistDesktop;
      if (desktopApi?.openExternal) {
        const result = await desktopApi.openExternal(proUpgradeUrl);
        if (result === false) {
          showToast('Could not open the Pro plans page.', 'error');
          return false;
        }
        return true;
      }
      window.location.href = proUpgradeUrl;
      return true;
    }

    async function openGoogleDriveUpgradeFlow() {
      setGoogleDriveImportStatus(googleDriveFeatureStatusLabel(), 'error');
      showToast('Google Drive import requires a Pro account.', 'warning');
      await openProUpgradePage();
    }

    function formatCapabilityLabel(capability: string) {
      const value = String(capability ?? '').trim();
      if (!value) return 'Unknown';
      const labels: Record<string, string> = {
        google_auth: 'Google Auth',
        playlist_sync: 'Playlist Sync',
        google_drive: 'Google Drive',
        fast_scan_cloud: 'Fast Scan Cloud',
        ios_access: 'iOS Access',
      };
      return labels[value] ?? value.split('_').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
    }

    function accountPlanSummary() {
      const subscription = serverAccountSession?.subscription && typeof serverAccountSession.subscription === 'object'
        ? serverAccountSession.subscription as Record<string, unknown>
        : null;
      if (!subscription) return isDebugFlavor ? 'Debug build' : 'No plan details';
      const planKey = String(subscription.plan_key ?? 'free').trim() || 'free';
      const status = String(subscription.status ?? 'inactive').trim() || 'inactive';
      return `${planKey} · ${status}`;
    }

    async function refreshServerAccountAccess(options: { registerDevice?: boolean } = {}) {
      if (!googleSignedInUser()) {
        serverAccountSession = null;
        serverEntitlements = new Set<string>();
        serverDeviceRegistrationAttempted = false;
        return;
      }
      try {
        const [sessionResponse, entitlementsResponse] = await Promise.all([
          fetch('/api/account/session'),
          fetch('/api/account/entitlements'),
        ]);
        const sessionPayload = await sessionResponse.json().catch(() => ({})) as Record<string, unknown>;
        const entitlementsPayload = await entitlementsResponse.json().catch(() => ({})) as Record<string, unknown>;
        serverAccountSession = sessionResponse.ok && sessionPayload.session && typeof sessionPayload.session === 'object'
          ? sessionPayload.session as Record<string, unknown>
          : null;
        const entitlementItems = entitlementsResponse.ok && entitlementsPayload.entitlements && typeof entitlementsPayload.entitlements === 'object'
          ? (entitlementsPayload.entitlements as Record<string, unknown>).entitlements
          : [];
        serverEntitlements = new Set(
          Array.isArray(entitlementItems)
            ? entitlementItems.map((value) => String(value ?? '').trim()).filter(Boolean)
            : [],
        );
        if (options.registerDevice && !serverDeviceRegistrationAttempted) {
          serverDeviceRegistrationAttempted = true;
          void fetch('/api/devices/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              platform: 'electron',
              deviceName: 'DJ Assist Desktop',
            }),
          }).catch(() => {
            serverDeviceRegistrationAttempted = false;
          });
        }
      } catch {
        serverAccountSession = null;
        serverEntitlements = new Set<string>();
      }
    }

    function syncGoogleAuthEntryPoint() {
      const user = googleSignedInUser();
      const googleConfigured = serverRuntimeSummary()?.googleAuthConfigured === true;
      if (googleAuthMainBtn) {
        googleAuthMainBtn.hidden = !googleAuthUiEnabled || !googleConfigured;
        googleAuthMainBtn.dataset.connected = user ? 'true' : 'false';
        googleAuthMainBtn.title = user ? `Google connected: ${String(user.email ?? user.name ?? 'signed in')}` : 'Google signed out';
      }
      if (googleAuthMainLabel) {
        googleAuthMainLabel.textContent = user ? 'Connected' : 'Sign In';
      }
    }

    function openGoogleAuthModal() {
      if (!googleAuthUiEnabled) return;
      const user = googleSignedInUser();
      const drive = googleDriveRuntimeSummary();
      const subscription = serverAccountSession?.subscription && typeof serverAccountSession.subscription === 'object'
        ? serverAccountSession.subscription as Record<string, unknown>
        : null;
      const planLabel = subscription
        ? `${String(subscription.plan_key ?? 'free')} · ${String(subscription.status ?? 'inactive')}`
        : 'No plan details';
      const statusEl = document.getElementById('google-auth-upsell-status') as HTMLElement | null;
      const signInLabel = document.getElementById('google-auth-upsell-sign-in-label') as HTMLElement | null;
      const signInBtn = document.getElementById('google-auth-upsell-sign-in-btn') as HTMLButtonElement | null;
      const signOutBtn = document.getElementById('google-auth-modal-sign-out-btn') as HTMLButtonElement | null;
      const declineBtn = document.getElementById('google-auth-upsell-decline-btn') as HTMLButtonElement | null;
      if (statusEl) {
        statusEl.textContent = user
          ? `${String(user.email ?? user.name ?? 'Google user')} · ${planLabel}${canUseGoogleDriveFeature() ? (drive?.connected ? ' · Drive access ready' : ' · account connected') : ' · Google Drive unavailable'}`
          : 'Sign in to connect your DJ Assist account.';
      }
      if (signInLabel) {
        signInLabel.textContent = user && !canUseGoogleDriveFeature() ? 'View Pro Plans' : user ? 'Reconnect Google' : 'Sign in with Google';
      }
      if (signInBtn) signInBtn.hidden = Boolean(user) && canUseGoogleDriveFeature();
      if (signOutBtn) signOutBtn.hidden = !user;
      if (declineBtn) declineBtn.hidden = true;
      openModal(googleAuthUpsellModal);
    }

    function maybeOpenGoogleAuthUpsell() {
      if (!googleAuthUiEnabled) return;
      if (googleAuthUpsellEvaluated) return;
      const server = serverRuntimeSummary();
      const user = server?.user && typeof server.user === 'object' ? server.user as Record<string, unknown> : null;
      if (!server || server.googleAuthConfigured !== true) return;
      if (user?.type === 'google') {
        googleAuthUpsellEvaluated = true;
        return;
      }
      if (hasDismissedGoogleAuthUpsell()) {
        googleAuthUpsellEvaluated = true;
        return;
      }
      googleAuthUpsellEvaluated = true;
      openGoogleAuthModal();
    }

    async function submitServerSettings() {
      if (serverSettingsBusy) return;
      serverSettingsBusy = true;
      const saveBtn = document.getElementById('server-settings-save-btn') as HTMLButtonElement | null;
      const enabledInput = document.getElementById('server-sync-enabled') as HTMLInputElement | null;
      const localDebugInput = document.getElementById('server-local-debug') as HTMLInputElement | null;
      const serverUrlInput = document.getElementById('server-url') as HTMLInputElement | null;
      const localServerUrlInput = document.getElementById('server-local-url') as HTMLInputElement | null;
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
      }
      setServerUiStatus('Saving server settings...', 'saving');
      try {
        const response = await fetch('/api/settings/server', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            enabled: Boolean(enabledInput?.checked),
            localDebug: Boolean(localDebugInput?.checked),
            serverUrl: serverUrlInput?.value.trim() ?? '',
            localServerUrl: localServerUrlInput?.value.trim() ?? '',
          }),
        });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) {
          setServerUiStatus(String(payload.error ?? 'Could not save server settings.'), 'error');
          return;
        }
        await loadRuntimeHealth();
        setServerUiStatus(serverRuntimeLabel(), 'success');
        showToast('Server sync settings updated.', 'success');
      } catch (error) {
        setServerUiStatus(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        serverSettingsBusy = false;
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Server Settings';
        }
      }
    }

    async function submitScanProfileSettings() {
      if (scanProfileSettingsBusy) return;
      scanProfileSettingsBusy = true;
      const saveBtn = document.getElementById('scan-profile-save-btn') as HTMLButtonElement | null;
      const modeInput = document.getElementById('scan-profile-mode') as HTMLSelectElement | null;
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
      }
      setScanProfileUiStatus('Saving scan profile...', 'saving');
      try {
        const response = await fetch('/api/settings/scan-profile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: modeInput?.value === 'low' || modeInput?.value === 'high' ? modeInput.value : 'auto',
          }),
        });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) {
          setScanProfileUiStatus(String(payload.error ?? 'Could not save scan profile.'), 'error');
          return;
        }
        await loadRuntimeHealth();
        setScanProfileUiStatus(scanProfileRuntimeLabel(), 'success');
        showToast('Scan profile updated.', 'success');
      } catch (error) {
        setScanProfileUiStatus(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        scanProfileSettingsBusy = false;
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Scan Profile';
        }
      }
    }

    async function logoutGoogleAuth() {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) {
        showToast('Could not sign out.', 'error');
        return false;
      }
      googleDriveFiles = [];
      googleDriveFilesLoaded = false;
      await loadRuntimeHealth();
      closeModal(googleAuthUpsellModal);
      renderLibraryPanel();
      showToast('Signed out of Google.', 'success');
      return true;
    }

    async function submitGoogleOauthCredentials() {
      if (googleOauthSettingsBusy) return;
      googleOauthSettingsBusy = true;
      const saveBtn = document.getElementById('google-oauth-save-btn') as HTMLButtonElement | null;
      const clientIdInput = document.getElementById('google-client-id') as HTMLInputElement | null;
      const clientSecretInput = document.getElementById('google-client-secret') as HTMLInputElement | null;
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
      }
      setGoogleOauthUiStatus('Saving Google OAuth settings…', 'saving');
      try {
        const response = await fetch('/api/settings/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clientId: clientIdInput?.value.trim() ?? '',
            clientSecret: clientSecretInput?.value.trim() ?? '',
          }),
        });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) {
          setGoogleOauthUiStatus(String(payload.error ?? 'Could not save Google OAuth settings.'), 'error');
          return;
        }
        await loadRuntimeHealth();
        renderLibraryPanel();
        setGoogleOauthUiStatus(googleOauthRuntimeLabel(), 'success');
        showToast('Google OAuth settings updated.', 'success');
      } catch (error) {
        setGoogleOauthUiStatus(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        googleOauthSettingsBusy = false;
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Google Settings';
        }
      }
    }

    function cloudProviderLabel(provider: 'dropbox') {
      return provider === 'dropbox' ? 'Dropbox' : 'Dropbox';
    }

    function cloudProviderSettingsKey(provider: 'dropbox') {
      return provider === 'dropbox' ? 'dropboxOauth' : 'dropboxOauth';
    }

    function cloudProviderRuntimeSummary(provider: 'dropbox') {
      const server = runtimeHealth?.server && typeof runtimeHealth.server === 'object'
        ? runtimeHealth.server as Record<string, unknown>
        : null;
      const summary = server?.[cloudProviderSettingsKey(provider)];
      return summary && typeof summary === 'object' ? summary as Record<string, unknown> : null;
    }

    function cloudProviderConnected(provider: 'dropbox') {
      const server = runtimeHealth?.server && typeof runtimeHealth.server === 'object'
        ? runtimeHealth.server as Record<string, unknown>
        : null;
      const summary = server?.[provider];
      return Boolean(summary && typeof summary === 'object' && (summary as Record<string, unknown>).connected);
    }

    function cloudProviderStatusLabel(provider: 'dropbox') {
      const summary = cloudProviderRuntimeSummary(provider);
      if (!summary) return `Sign in to connect ${cloudProviderLabel(provider)}.`;
      if (summary.configured) return `${cloudProviderLabel(provider)} OAuth configured.`;
      return `Sign in to connect ${cloudProviderLabel(provider)}.`;
    }

    function cloudProviderConfigured(provider: 'dropbox') {
      const summary = cloudProviderRuntimeSummary(provider);
      return Boolean(summary?.configured);
    }

    function syncHideDuplicateCopiesControl() {
      hideDuplicateCopiesEl = document.getElementById('hide-duplicate-copies') as HTMLInputElement | null;
      if (hideDuplicateCopiesEl) hideDuplicateCopiesEl.checked = Boolean(preferences.hideDuplicateCopies);
    }

    async function startCloudSignIn(provider: 'dropbox') {
      const label = cloudProviderLabel(provider);
      try {
        const desktopApi = (window as Window & {
          djAssistDesktop?: {
            appUrl?: string | null;
            getAppUrl?: () => Promise<string | null>;
            openExternal?: (url: string) => Promise<boolean>;
          };
        }).djAssistDesktop;
        const dynamicAppUrl = desktopApi?.getAppUrl ? await desktopApi.getAppUrl().catch(() => null) : null;
        const appBaseUrl =
          String(dynamicAppUrl ?? '').trim() ||
          String(desktopApi?.appUrl ?? '').trim() ||
          window.location.origin;
        const targetUrl = new URL(`/api/auth/cloud/${provider}/start`, appBaseUrl).toString();
        if (desktopApi?.openExternal) {
          const result = await desktopApi.openExternal(targetUrl);
          if (result === false) {
            showToast(`Could not open the browser for ${label} sign-in.`, 'error');
            return;
          }
        } else {
          window.location.href = targetUrl;
          return;
        }
        setTimeout(() => {
          void loadRuntimeHealth().then(() => {
            syncAddMusicUi();
            renderLibraryPanel();
          });
        }, 3000);
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), 'error');
      }
    }

    async function importCloudLibrary(provider: CloudImportProvider, options: { folderId?: string | null; folderName?: string | null; folders?: Array<{ id: string; name: string }> } = {}) {
      const label = cloudProviderLabel(provider);
      const button = document.getElementById(`${provider}-import-btn`) as HTMLButtonElement | null;
      const explicitFolders = Array.isArray(options.folders) && options.folders.length
        ? options.folders.map((folder) => ({
          id: String(folder.id ?? '').trim(),
          name: String(folder.name ?? '').trim() || 'Untitled folder',
        })).filter((folder) => Boolean(folder.id))
        : null;
      const selectedFolderId = String(options.folderId ?? selectedCloudImportFolders[provider][0]?.id ?? '').trim();
      const selectedFolderName = String(options.folderName ?? selectedCloudImportFolders[provider][0]?.name ?? '').trim();
      const folders = explicitFolders ?? (selectedFolderId ? [{ id: selectedFolderId, name: selectedFolderName || 'Untitled folder' }] : []);
      const folderIds = folders.map((folder) => folder.id).filter(Boolean);
      const folderNames = folders.map((folder) => folder.name).filter(Boolean);
      const scopeLabel = folders.length
        ? folders.map((folder) => folder.name || folder.id).join(', ')
        : `All audio files in ${label}`;
      const abortController = new AbortController();
      cloudImportAbortControllers[provider] = abortController;
      try {
        activeCloudImportProvider = provider;
        setCloudImportStageState(provider, {
          stage: 'discovering',
          label: `Starting ${label} import`,
          detail: 'Preparing the import pipeline',
          current: 0,
          total: 2000,
          meta: `Preparing the import pipeline for up to 2000 audio files`,
          scopeLabel,
          busy: true,
        });
        setCloudImportStatus(provider, `Importing ${label} metadata…`, 'saving');
        setScanProgressSource(`${label} import`);
        setScanStatus(`Importing ${label} metadata…`, 'running');
        if (button) {
          button.disabled = true;
          button.textContent = 'Importing…';
        }
        startCloudImportProgressPolling(provider);
        const response = await fetch(`/api/cloud/${provider}/import`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            maxFiles: 2000,
            folderId: folderIds[0] || null,
            folderName: folderNames[0] || null,
            folderIds,
            folderNames,
          }),
          signal: abortController.signal,
        });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) {
          if (isAbortError(payload)) {
            throw new Error('Import cancelled');
          }
          setCloudImportStageState(provider, {
            stage: 'error',
            label: `${label} import failed`,
            detail: String(payload.error ?? `Could not import from ${label}.`),
            current: 0,
            total: 0,
            meta: 'Review the error and try again',
            busy: false,
          });
          setCloudImportStatus(provider, String(payload.error ?? `Could not import from ${label}.`), 'error');
          setScanStatus(`${label} import failed`, 'error');
          showToast(String(payload.error ?? `Could not import from ${label}.`), 'error');
          return;
        }
        setCloudImportStageState(provider, {
          stage: 'complete',
          label: `${label} import complete`,
          detail: `${Number(payload.local_tracks_imported ?? 0)} added, ${Number(payload.local_tracks_updated ?? 0)} updated locally`,
          current: Number(payload.drive_files_scanned ?? 0),
          total: Number(payload.drive_files_scanned ?? 0),
          meta: `${Number(payload.tracks_received ?? 0)} tracks sent to the server`,
          busy: false,
        });
        setCloudImportStatus(provider, `${label} import complete.`, 'success');
        setScanStatus(`${label} import complete`, 'success');
        showToast(`${label} import complete.`, 'success');
        await Promise.all([
          loadTracks(searchEl.value.trim()),
          loadLibraryOverview(),
        ]);
      } catch (error) {
        if (isAbortError(error) || String((error as Error)?.message ?? '').toLowerCase().includes('cancelled')) {
          setCloudImportStageState(provider, {
            stage: 'error',
            label: 'Import cancelled',
            detail: `The ${label} import was stopped.`,
            current: 0,
            total: 0,
            meta: 'The import stopped before completion',
            busy: false,
          });
          setCloudImportStatus(provider, `${label} import cancelled.`, 'error');
          setScanStatus(`${label} import cancelled`, 'error');
          showToast(`${label} import stopped.`, 'warning');
          showProgressToast(cloudImportToastKey(provider), `${label} import stopped.`, 'warning', true);
          return;
        }
        setCloudImportStageState(provider, {
          stage: 'error',
          label: `${label} import failed`,
          detail: error instanceof Error ? error.message : String(error),
          current: 0,
          total: 0,
          meta: 'Review the error and try again',
          busy: false,
        });
        setCloudImportStatus(provider, error instanceof Error ? error.message : String(error), 'error');
        setScanStatus(`${label} import failed`, 'error');
        showToast(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        if (cloudImportAbortControllers[provider] === abortController) {
          cloudImportAbortControllers[provider] = null;
        }
        if (cloudImportProgressTimers[provider]) {
          window.setTimeout(() => {
            stopCloudImportProgressPolling(provider);
          }, 3000);
        } else {
          stopCloudImportProgressPolling(provider);
        }
        if (button) {
          button.disabled = false;
          button.textContent = `Import ${label}`;
        }
      }
    }

    function stopGoogleSignInPoll() {
      if (googleSignInPollTimer) {
        clearInterval(googleSignInPollTimer);
        googleSignInPollTimer = null;
      }
      googleSignInPendingAt = null;
    }

    async function checkGoogleSignInCompleted(): Promise<boolean> {
      try {
        const res = await fetch('/api/settings/server', { cache: 'no-store' });
        if (!res.ok) return false;
        const payload = await res.json() as Record<string, unknown>;
        const server = payload.server && typeof payload.server === 'object'
          ? payload.server as Record<string, unknown>
          : null;
        if (server) runtimeHealth = { ...(runtimeHealth ?? {}), server };
        return String((server?.user as Record<string, unknown> | undefined)?.type ?? '') === 'google';
      } catch {
        return false;
      }
    }

    function startGoogleSignInPoll() {
      stopGoogleSignInPoll();
      googleSignInPendingAt = Date.now();
      const VPN_WARNING_MS = 25_000;
      googleSignInPollTimer = setInterval(async () => {
        const done = await checkGoogleSignInCompleted();
        if (done) {
          stopGoogleSignInPoll();
          closeModal(vpnWarningModal);
          await loadRuntimeHealth();
          return;
        }
        if (googleSignInPendingAt && Date.now() - googleSignInPendingAt >= VPN_WARNING_MS) {
          if (!vpnWarningModal?.classList.contains('open')) {
            openModal(vpnWarningModal);
          }
        }
      }, 3000);
    }

    async function signInWithGoogle() {
      if (!googleAuthUiEnabled) return;
      try {
        localStorage.setItem(googleAuthUpsellDismissedKey, '1');
      } catch {
        // ignore local storage failures
      }
      const desktopApi = (window as Window & {
        djAssistDesktop?: {
          appUrl?: string | null;
          getAppUrl?: () => Promise<string | null>;
          openExternal?: (url: string) => Promise<boolean>;
        };
      }).djAssistDesktop;
      const dynamicAppUrl = desktopApi?.getAppUrl ? await desktopApi.getAppUrl().catch(() => null) : null;
      const appBaseUrl =
        String(dynamicAppUrl ?? '').trim() ||
        String(desktopApi?.appUrl ?? '').trim() ||
        window.location.origin;
      const targetUrl = new URL('/api/auth/google/start', appBaseUrl).toString();
      if (desktopApi?.openExternal) {
        const result = await desktopApi.openExternal(targetUrl);
        if (result === false) {
          showToast('Could not open the browser for Google sign-in.', 'error');
          return;
        }
        startGoogleSignInPoll();
        return;
      }
      window.location.href = targetUrl;
    }

    async function importGoogleDriveMetadata(options: { folders?: Array<{ id: string; name: string }> } = {}) {
      if (!canUseGoogleDriveFeature()) {
        if (googleSignedInUser()) {
          await openGoogleDriveUpgradeFlow();
        } else {
          setGoogleDriveImportStatus(googleDriveFeatureStatusLabel(), 'error');
          showToast(googleDriveFeatureStatusLabel(), 'warning');
          openGoogleAuthModal();
        }
        return;
      }
      if (googleDriveImportBusy) return;
      googleDriveImportBusy = true;
      const abortController = new AbortController();
      googleDriveImportAbortController = abortController;
      const folders = options.folders?.length
        ? options.folders.map((folder) => ({
          id: String(folder.id ?? '').trim(),
          name: String(folder.name ?? '').trim() || 'Untitled folder',
        })).filter((folder) => Boolean(folder.id))
        : selectedGoogleDriveFolders;
      const folderIds = folders.map((folder) => folder.id).filter(Boolean);
      const folderNames = folders.map((folder) => folder.name).filter(Boolean);
      const folderLabel = folders.length ? folders.map((folder) => folder.name || 'Selected folder').join(', ') : selectedGoogleDriveFolderLabel();
      setScanProgressSource('Google Drive import');
      selectedSourceIndicatorVisible = false;
      syncSelectedSourceIndicator();
      const maxFiles = 2000;
      setGoogleDriveImportStageState({
        stage: 'discovering',
        label: 'Starting Google Drive import',
        detail: folderLabel,
        current: 0,
        total: maxFiles,
        meta: `Preparing the import pipeline for up to ${maxFiles} audio files`,
      });
      googleDriveImportScopeLabel = folderLabel;
      googleDriveImportFailedCount = 0;
      startGoogleDriveImportProgressPolling();
      const button = document.getElementById('google-drive-import-btn') as HTMLButtonElement | null;
      if (button) {
        button.disabled = true;
        button.textContent = 'Importing…';
      }
      setGoogleDriveImportStatus('Fetching Google Drive metadata and sending it to the server…', 'saving');
      setScanStatus('Importing Google Drive metadata…', 'running');
      setScanProgress(0, maxFiles, folderLabel);
      appendScanLog(
        `Google Drive import started: scope=${folderLabel}`,
        'info',
        {
          category: 'google-drive-import',
          folderIds,
          folderId: folderIds[0] || null,
          folderName: folderNames[0] || null,
        },
        { eventType: 'google_drive_import_started' },
      );
      try {
        const response = await fetch('/api/google-drive/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            maxFiles,
            folderIds,
            folderNames,
            folderId: folderIds[0] || undefined,
            folderName: folderNames[0] || undefined,
          }),
          signal: abortController.signal,
        });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        appendScanLog(
          `Google Drive import response: status=${response.status} ok=${response.ok ? 'yes' : 'no'}`,
          response.ok ? 'info' : 'warning',
          {
            category: 'google-drive-import',
            status: response.status,
            ok: response.ok,
            payload,
          },
          { eventType: 'google_drive_import_response' },
        );
        if (!response.ok) {
          setGoogleDriveImportStatus(String(payload.error ?? 'Google Drive import failed.'), 'error');
          setScanStatus('Google Drive import failed', 'error');
          setScanProgress(0, 0, 'Google Drive import failed');
          showProgressToast('google-drive-import-progress', `Google Drive import failed: ${String(payload.error ?? 'Unknown import error.')}`, 'error', true);
          appendScanLog(
            `Google Drive import failed: ${String(payload.error ?? 'Unknown import error.')}`,
            'error',
            {
              category: 'google-drive-import',
              status: response.status,
              payload,
            },
            { eventType: 'google_drive_import_failed' },
          );
          return;
        }
        const imported = Number(payload.tracks_received ?? 0);
        const scanned = Number(payload.drive_files_scanned ?? imported);
        const localImported = Number(payload.local_tracks_imported ?? 0);
        const localUpdated = Number(payload.local_tracks_updated ?? 0);
        const truncated = payload.truncated === true;
        setGoogleDriveImportStageState({
          stage: 'complete',
          label: 'Import complete',
          detail: `${localImported} added, ${localUpdated} updated locally`,
          current: scanned,
          total: scanned,
          meta: `${imported} tracks sent to the server${truncated ? ' · import limit reached' : ''}`,
        });
        setGoogleDriveImportStatus(
          `Imported ${imported} Drive tracks to the server from ${selectedGoogleDriveFolderLabel()}${truncated ? ' (stopped at the import limit).' : '.'}`,
          'success',
        );
        setScanStatus('Google Drive import complete', 'success');
        setScanProgress(scanned, scanned, selectedGoogleDriveFolderLabel());
        showProgressToast('google-drive-import-progress', `Google Drive import complete: ${localImported} added, ${localUpdated} updated locally, ${imported} sent to server.`, 'success', true);
        await Promise.all([
          loadTracks(searchEl.value.trim()),
          loadLibraryOverview(),
        ]);
        appendScanLog(
          `Google Drive import finished: local_added=${localImported} local_updated=${localUpdated} server_received=${imported} scanned=${scanned}${truncated ? ' truncated=yes' : ''}`,
          'success',
          {
            category: 'google-drive-import',
            localImported,
            localUpdated,
            imported,
            scanned,
            truncated,
          },
          { eventType: 'google_drive_import_finished' },
        );
        showToast(
          `Drive import complete: ${localImported} added, ${localUpdated} updated locally, ${imported} sent to server from ${scanned} files in ${selectedGoogleDriveFolderLabel()}.`,
          'success',
        );
        selectedGoogleDriveFolders = [];
        updateScanDirectoryDisplay();
        syncAddMusicUi();
      } catch (error) {
        if (isAbortError(error)) {
          setGoogleDriveImportStatus('Google Drive import cancelled.', 'error');
          setGoogleDriveImportStageState({
            stage: 'error',
            label: 'Import cancelled',
            detail: 'The Google Drive import was stopped.',
            current: 0,
            total: 0,
            meta: 'The import stopped before completion',
          });
          setScanStatus('Google Drive import cancelled', 'error');
          setScanProgress(0, 0, 'Import cancelled');
          showToast('Google Drive import stopped.', 'warning');
          showProgressToast('google-drive-import-progress', 'Google Drive import stopped.', 'warning', true);
          return;
        }
        setGoogleDriveImportStageState({
          stage: 'error',
          label: 'Import failed',
          detail: error instanceof Error ? error.message : String(error),
          current: 0,
          total: 0,
          meta: 'Review the error and try again',
        });
        setGoogleDriveImportStatus(error instanceof Error ? error.message : String(error), 'error');
        setScanStatus('Google Drive import failed', 'error');
        setScanProgress(0, 0, 'Google Drive import failed');
        showProgressToast('google-drive-import-progress', `Google Drive import failed: ${error instanceof Error ? error.message : String(error)}`, 'error', true);
        appendScanLog(
          `Google Drive import exception: ${error instanceof Error ? error.message : String(error)}`,
          'error',
          {
            category: 'google-drive-import',
            folderIds: selectedGoogleDriveFolders.map((f) => f.id),
            folderId: selectedGoogleDriveFolders[0]?.id || null,
          },
          { eventType: 'google_drive_import_exception' },
        );
      } finally {
        if (googleDriveImportAbortController === abortController) {
          googleDriveImportAbortController = null;
        }
        googleDriveImportBusy = false;
        setScanProgressSource('Local scan');
        if (googleDriveImportProgressTimer) {
          window.setTimeout(() => {
            stopGoogleDriveImportProgressPolling();
          }, 3000);
        }
        if (button) {
          button.disabled = false;
          button.textContent = 'Import Google Drive Metadata';
        }
      }
    }

    function googleDriveFolderPathLabel() {
      if (!googleDriveFolderTrail.length) return 'Current folder: My Drive';
      return `Current folder: My Drive / ${googleDriveFolderTrail.map((item) => item.name).join(' / ')}`;
    }

    function currentGoogleDriveFolder() {
      return googleDriveFolderTrail[googleDriveFolderTrail.length - 1] ?? null;
    }

    function formatGoogleDriveFolderItemMeta(file: Record<string, unknown>) {
      const size = formatDriveFileSize(file.size);
      const modified = formatDriveModifiedTime(file.modifiedTime);
      return [size !== '--' ? size : '', modified !== '--' ? modified : ''].filter(Boolean).join(' · ') || 'Audio file';
    }

    function googleDriveSearchMatches(value: string, query: string) {
      const needle = query.trim().toLowerCase();
      if (!needle) return true;
      return String(value ?? '').toLowerCase().includes(needle);
    }

    function renderGoogleDriveFolderPicker() {
      const listEl = document.getElementById('google-drive-folder-list') as HTMLElement | null;
      const sidebarEl = document.getElementById('google-drive-folder-sidebar') as HTMLElement | null;
      const pathEl = document.getElementById('google-drive-folder-path') as HTMLElement | null;
      const searchEl = document.getElementById('google-drive-folder-search') as HTMLInputElement | null;
      const backBtn = document.getElementById('google-drive-folder-back-btn') as HTMLButtonElement | null;
      const useCurrentBtn = document.getElementById('google-drive-folder-use-current-btn') as HTMLButtonElement | null;
      const useSelectedBtn = document.getElementById('google-drive-use-selected-btn') as HTMLButtonElement | null;
      const searchQuery = googleDriveFolderSearchQuery.trim();
      if (pathEl) pathEl.textContent = searchQuery
        ? `Search results for "${searchQuery}"`
        : googleDriveFolderPathLabel();
      if (searchEl && searchEl.value !== googleDriveFolderSearchQuery) {
        searchEl.value = googleDriveFolderSearchQuery;
      }
      if (backBtn) backBtn.disabled = googleDriveFoldersBusy || googleDriveFolderTrail.length === 0;
      if (useCurrentBtn) {
        useCurrentBtn.disabled = googleDriveFoldersBusy || googleDriveFolderTrail.length === 0;
        useCurrentBtn.textContent = googleDriveFolderTrail.length
          ? `Use "${googleDriveFolderTrail[googleDriveFolderTrail.length - 1]?.name ?? 'This Folder'}"`
          : 'Use This Folder';
      }
      if (useSelectedBtn) {
        useSelectedBtn.hidden = selectedGoogleDriveFolders.length === 0;
        useSelectedBtn.textContent = selectedGoogleDriveFolders.length === 1
          ? `Use 1 Selected Folder`
          : `Use ${selectedGoogleDriveFolders.length} Selected Folders`;
      }
      if (sidebarEl) {
        const currentFolder = currentGoogleDriveFolder();
        const sidebarItems = [
          `
            <button type="button" class="google-drive-sidebar-item ${googleDriveFolderTrail.length === 0 ? 'active' : ''}" data-drive-root="true">
              <span class="google-drive-sidebar-item-title">My Drive</span>
              <span class="google-drive-sidebar-item-meta">Top-level folders</span>
            </button>
          `,
          favoritedGoogleDriveFolders.length ? `
            <div class="google-drive-sidebar-section">Favorites</div>
            ${favoritedGoogleDriveFolders.map((fav) => `
              <button type="button" class="google-drive-sidebar-item ${currentFolder?.id === fav.id ? 'active' : ''}" data-drive-jump-id="${esc(fav.id)}" data-drive-jump-name="${esc(fav.name)}">
                <span class="google-drive-sidebar-item-title">★ ${esc(fav.name || 'Favorited folder')}</span>
                <span class="google-drive-sidebar-item-meta">Favorite</span>
              </button>
            `).join('')}
          ` : '',
          ...selectedGoogleDriveFolders.map((sel) => `
            <button type="button" class="google-drive-sidebar-item ${currentFolder?.id === sel.id ? 'active' : ''}" data-drive-jump-id="${esc(sel.id)}" data-drive-jump-name="${esc(sel.name || 'Selected folder')}">
              <span class="google-drive-sidebar-item-title">${esc(sel.name || 'Selected folder')} ✓</span>
              <span class="google-drive-sidebar-item-meta">Selected</span>
            </button>
          `),
          googleDriveFolderTrail.map((folder, index) => `
            <button type="button" class="google-drive-sidebar-item ${index === googleDriveFolderTrail.length - 1 ? 'active' : ''}" data-drive-jump-id="${esc(folder.id)}" data-drive-jump-name="${esc(folder.name)}" data-drive-jump-depth="${index}">
              <span class="google-drive-sidebar-item-title">${esc(folder.name)}</span>
              <span class="google-drive-sidebar-item-meta">${index === 0 ? 'Inside My Drive' : `Level ${index + 1}`}</span>
            </button>
          `).join(''),
        ].filter(Boolean).join('');
        sidebarEl.innerHTML = sidebarItems;
        sidebarEl.querySelector('[data-drive-root="true"]')?.addEventListener('click', () => {
          void loadGoogleDriveFolders({
            parentId: '',
            trail: [],
          });
        });
        sidebarEl.querySelectorAll('[data-drive-jump-id]').forEach((button) => {
          button.addEventListener('click', () => {
            const element = button as HTMLElement;
            const folderId = String(element.dataset.driveJumpId ?? '').trim();
            const folderName = String(element.dataset.driveJumpName ?? '').trim() || 'Untitled folder';
            const depth = Number(element.dataset.driveJumpDepth ?? '-1');
            if (!folderId) return;
            const trail = depth >= 0
              ? googleDriveFolderTrail.slice(0, depth + 1)
              : [{ id: folderId, name: folderName }];
            void loadGoogleDriveFolders({
              parentId: folderId,
              trail,
            });
          });
        });
      }
      if (!listEl) return;
      if (googleDriveFoldersBusy || googleDriveFolderFilesBusy) {
        listEl.innerHTML = searchQuery
          ? `<div class="empty">Searching Google Drive for “${esc(searchQuery)}”…</div>`
          : '<div class="empty">Loading Google Drive folder contents…</div>';
        return;
      }
      const filteredFolders = googleDriveFolders.filter((folder) => {
        const name = String(folder.name ?? 'Untitled folder');
        return googleDriveSearchMatches(name, searchQuery);
      });
      const filteredFiles = googleDriveFolderFiles.filter((file) => {
        const name = String(file.name ?? 'Untitled');
        const mimeType = String(file.mimeType ?? '');
        return googleDriveSearchMatches(name, searchQuery) || googleDriveSearchMatches(mimeType, searchQuery);
      });
      const folderMarkup = filteredFolders.map((folder) => {
        const fid = String(folder.id ?? '');
        const fname = String(folder.name ?? 'Untitled folder');
        const isSelected = selectedGoogleDriveFolders.some((f) => f.id === fid);
        const isFavorited = favoritedGoogleDriveFolders.some((f) => f.id === fid);
        return `
          <div
            class="google-drive-browser-row folder${isSelected ? ' selected' : ''}"
            role="button"
            tabindex="0"
            data-drive-folder-id="${esc(fid)}"
            data-drive-folder-name="${esc(fname)}"
            data-drive-open-folder="true"
            title="Click to browse · Shift+click to select"
          >
            <span class="google-drive-browser-row-icon" aria-hidden="true">${isSelected ? '✓' : '📁'}</span>
            <span class="google-drive-browser-row-copy">
              <strong>${esc(fname)}</strong>
              <span>${isSelected ? 'Selected · Shift+click to deselect' : `${esc(googleDriveFolderTrail.length ? 'Folder' : 'Folder in My Drive')} · Shift+click to select`}</span>
            </span>
            <button
              type="button"
              class="google-drive-fav-btn${isFavorited ? ' favorited' : ''}"
              data-drive-fav-id="${esc(fid)}"
              data-drive-fav-name="${esc(fname)}"
              title="${isFavorited ? 'Remove from favorites' : 'Add to favorites'}"
              aria-label="${isFavorited ? 'Remove from favorites' : 'Add to favorites'}"
            >${isFavorited ? '★' : '☆'}</button>
            <span class="google-drive-browser-row-trailing" aria-hidden="true">${isSelected ? '✓' : '›'}</span>
          </div>
        `;
      }).join('');
      const fileMarkup = filteredFiles.map((file) => `
        <div class="google-drive-browser-row file">
          <span class="google-drive-browser-row-icon audio" aria-hidden="true">♪</span>
          <span class="google-drive-browser-row-copy">
            <strong>${esc(String(file.name ?? 'Untitled'))}</strong>
            <span>${esc(formatGoogleDriveFolderItemMeta(file))}</span>
          </span>
        </div>
      `).join('');
      listEl.innerHTML = folderMarkup || fileMarkup
        ? `${folderMarkup}${fileMarkup}`
        : `<div class="empty">${searchQuery ? `No Google Drive folders or audio files match “${esc(searchQuery)}”.` : 'No folders or audio files found here.'}</div>`;
      listEl.querySelectorAll('[data-drive-open-folder="true"]').forEach((button) => {
        button.addEventListener('mousedown', (e) => {
          const element = button.closest('[data-drive-folder-id]') as HTMLElement | null;
          if (!element) return;
          const handled = handleGoogleDriveFolderShiftGesture(element, e as MouseEvent);
          if (!handled) return;
        });
        button.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('[data-drive-fav-id]')) return;
          const element = button.closest('[data-drive-folder-id]') as HTMLElement | null;
          if (!element) return;
          const folderId = String(element.dataset.driveFolderId ?? '').trim();
          const folderName = String(element.dataset.driveFolderName ?? 'Untitled folder').trim() || 'Untitled folder';
          if (!folderId) return;
          if (gdriveDragGestureRowId === folderId || gdriveDragProcessedIds.has(folderId)) {
            return;
          }
          const wasSearching = Boolean(googleDriveFolderSearchQuery.trim());
          if (wasSearching) {
            googleDriveFolderSearchQuery = '';
          }
          void loadGoogleDriveFolders({
            parentId: folderId,
            trail: wasSearching
              ? [{ id: folderId, name: folderName }]
              : [...googleDriveFolderTrail, { id: folderId, name: folderName }],
          });
        });
        button.addEventListener('keydown', (event) => {
          const keyboardEvent = event as KeyboardEvent;
          if (keyboardEvent.key !== 'Enter' && keyboardEvent.key !== ' ') return;
          keyboardEvent.preventDefault();
          const element = button.closest('[data-drive-folder-id]') as HTMLElement | null;
          if (!element) return;
          if (handleGoogleDriveFolderShiftGesture(element, keyboardEvent)) {
            return;
          }
          const folderId = String(element.dataset.driveFolderId ?? '').trim();
          const folderName = String(element.dataset.driveFolderName ?? 'Untitled folder').trim() || 'Untitled folder';
          if (!folderId) return;
          const wasSearching = Boolean(googleDriveFolderSearchQuery.trim());
          if (wasSearching) {
            googleDriveFolderSearchQuery = '';
          }
          void loadGoogleDriveFolders({
            parentId: folderId,
            trail: wasSearching
              ? [{ id: folderId, name: folderName }]
              : [...googleDriveFolderTrail, { id: folderId, name: folderName }],
          });
        });
      });
      listEl.querySelectorAll<HTMLElement>('[data-drive-fav-id]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const folderId = String(btn.dataset.driveFavId ?? '').trim();
          const folderName = String(btn.dataset.driveFavName ?? '').trim();
          if (!folderId) return;
          toggleGdriveFavorite(folderId, folderName);
        });
      });

      if (searchEl) {
        searchEl.placeholder = googleDriveFoldersBusy || googleDriveFolderFilesBusy
          ? 'Searching Google Drive…'
          : 'Search folders or files';
      }
    }

    async function loadGoogleDriveFolders(options: {
      parentId?: string;
      trail?: Array<{ id: string; name: string }>;
      search?: string;
    } = {}) {
      const search = String(options.search ?? '').trim();
      const requestSeq = ++googleDriveFolderSearchRequestSeq;
      googleDriveFoldersBusy = true;
      googleDriveFolderFilesBusy = true;
      googleDriveFolderTrail = options.trail ?? [];
      googleDriveFolderFiles = [];
      renderGoogleDriveFolderPicker();
      setGoogleDriveFolderStatus(
        search
          ? `Searching Google Drive for "${search}"…`
          : 'Loading Google Drive folders with read-only access…',
        'saving',
      );
      appendScanLog(
        search
          ? `Google Drive search loading: query=${search}`
          : `Google Drive folders loading: parent=${String(options.parentId ?? '').trim() || 'root'}`,
        'info',
        {
          category: 'google-drive-folders',
          parentId: String(options.parentId ?? '').trim() || null,
          search: search || null,
          trail: googleDriveFolderTrail,
        },
        { eventType: search ? 'google_drive_search_loading' : 'google_drive_folders_loading' },
      );
      try {
        const parentId = String(options.parentId ?? '').trim();
        const query = new URLSearchParams();
        if (search) {
          query.set('search', search);
        } else if (parentId) {
          query.set('parentId', parentId);
        }
        const foldersPromise = fetch(`/api/google-drive/folders${query.toString() ? `?${query.toString()}` : ''}`);
        const filesPromise = search
          ? (() => {
            const filesQuery = new URLSearchParams();
            filesQuery.set('search', search);
            filesQuery.set('limit', '100');
            return fetch(`/api/google-drive/files?${filesQuery.toString()}`);
          })()
          : parentId
          ? (() => {
            const filesQuery = new URLSearchParams();
            filesQuery.set('folderId', parentId);
            filesQuery.set('limit', '100');
            return fetch(`/api/google-drive/files?${filesQuery.toString()}`);
          })()
          : Promise.resolve(null);
        const [foldersResponse, filesResponse] = await Promise.all([foldersPromise, filesPromise]);
        const foldersPayload = await foldersResponse.json().catch(() => ({})) as Record<string, unknown>;
        const filesPayload = filesResponse
          ? await filesResponse.json().catch(() => ({})) as Record<string, unknown>
          : {};
        if (requestSeq !== googleDriveFolderSearchRequestSeq) return;
        if (!foldersResponse.ok) {
          setGoogleDriveFolderStatus(
            String(foldersPayload.error ?? (search ? 'Could not search Google Drive folders.' : 'Could not load Google Drive folders.')),
            'error',
          );
          googleDriveFolders = [];
          googleDriveFolderFiles = [];
          appendScanLog(
            search
              ? `Google Drive search failed: ${String(foldersPayload.error ?? 'Could not search folders.')}`
              : `Google Drive folders failed: ${String(foldersPayload.error ?? 'Could not load folders.')}`,
            'error',
            {
              category: 'google-drive-folders',
              status: foldersResponse.status,
              payload: foldersPayload,
              search: search || null,
            },
            { eventType: search ? 'google_drive_search_failed' : 'google_drive_folders_failed' },
          );
          return;
        }
        if (filesResponse && !filesResponse.ok) {
          setGoogleDriveFolderStatus(
            String(filesPayload.error ?? (search ? 'Could not search Google Drive files.' : 'Could not load Google Drive files.')),
            'error',
          );
          googleDriveFolders = Array.isArray(foldersPayload.folders) ? foldersPayload.folders as Record<string, unknown>[] : [];
          googleDriveFolderFiles = [];
          appendScanLog(
            search
              ? `Google Drive search files failed: ${String(filesPayload.error ?? 'Could not search files.')}`
              : `Google Drive files failed: ${String(filesPayload.error ?? 'Could not load files.')}`,
            'error',
            {
              category: 'google-drive-files',
              parentId: parentId || null,
              status: filesResponse.status,
              payload: filesPayload,
              search: search || null,
            },
            { eventType: search ? 'google_drive_search_files_failed' : 'google_drive_files_failed' },
          );
          return;
        }
        googleDriveFolders = Array.isArray(foldersPayload.folders) ? foldersPayload.folders as Record<string, unknown>[] : [];
        googleDriveFolderFiles = filesResponse && Array.isArray(filesPayload.files) ? filesPayload.files as Record<string, unknown>[] : [];
        setGoogleDriveFolderStatus(
          search
            ? `Showing ${googleDriveFolders.length} folders and ${googleDriveFolderFiles.length} audio files matching "${search}".`
            : `Showing ${googleDriveFolders.length} folders and ${googleDriveFolderFiles.length} audio files. DJ Assist only uses read access.`,
          'success',
        );
        appendScanLog(
          search
            ? `Google Drive search loaded: folders=${googleDriveFolders.length} files=${googleDriveFolderFiles.length} query=${search}`
            : `Google Drive folders loaded: folders=${googleDriveFolders.length} files=${googleDriveFolderFiles.length} parent=${parentId || 'root'}`,
          'success',
          {
            category: 'google-drive-folders',
            parentId: parentId || null,
            count: googleDriveFolders.length,
            fileCount: googleDriveFolderFiles.length,
            search: search || null,
          },
          { eventType: search ? 'google_drive_search_loaded' : 'google_drive_folders_loaded' },
        );
      } catch (error) {
        if (requestSeq !== googleDriveFolderSearchRequestSeq) return;
        googleDriveFolders = [];
        googleDriveFolderFiles = [];
        setGoogleDriveFolderStatus(error instanceof Error ? error.message : String(error), 'error');
        appendScanLog(
          search
            ? `Google Drive search exception: ${error instanceof Error ? error.message : String(error)}`
            : `Google Drive folders exception: ${error instanceof Error ? error.message : String(error)}`,
          'error',
          {
            category: 'google-drive-folders',
            parentId: String(options.parentId ?? '').trim() || null,
            search: search || null,
          },
          { eventType: search ? 'google_drive_search_exception' : 'google_drive_folders_exception' },
        );
      } finally {
        if (requestSeq !== googleDriveFolderSearchRequestSeq) return;
        googleDriveFoldersBusy = false;
        googleDriveFolderFilesBusy = false;
        renderGoogleDriveFolderPicker();
      }
    }

    // Single-folder select — used by "Use This Folder" (replaces any prior selection).
    function applySelectedGoogleDriveFolder(folderId: string, folderName: string) {
      scanSourceMode = 'google_drive';
      selectedSourceIndicatorVisible = true;
      selectedGoogleDriveFolders = folderId.trim()
        ? [{ id: folderId.trim(), name: folderName.trim() }]
        : [];
      googleDriveFiles = [];
      googleDriveFilesLoaded = false;
      updateScanDirectoryDisplay();
      renderLibraryPanel();
      syncAddMusicUi();
      closeModal(googleDriveFolderModal);
      showToast(
        selectedGoogleDriveFolders.length
          ? `Google Drive folder selected: ${folderName || 'Selected folder'}.`
          : 'Google Drive scope reset to all audio files.',
        'success',
      );
    }

    function saveGdriveFavorites() {
      try { localStorage.setItem(gdriveFavoritesKey, JSON.stringify(favoritedGoogleDriveFolders)); } catch { /* ignore */ }
    }

    function toggleGdriveFavorite(folderId: string, folderName: string) {
      const idx = favoritedGoogleDriveFolders.findIndex((f) => f.id === folderId);
      if (idx >= 0) {
        favoritedGoogleDriveFolders.splice(idx, 1);
      } else {
        favoritedGoogleDriveFolders.push({ id: folderId.trim(), name: folderName.trim() });
      }
      saveGdriveFavorites();
      renderGoogleDriveFolderPicker();
    }

    // Shift+click: toggle a folder in/out of the multi-selection without closing the modal.
    function toggleGoogleDriveFolderSelection(folderId: string, folderName: string) {
      const idx = selectedGoogleDriveFolders.findIndex((f) => f.id === folderId.trim());
      if (idx >= 0) {
        selectedGoogleDriveFolders.splice(idx, 1);
      } else {
        selectedGoogleDriveFolders.push({ id: folderId.trim(), name: folderName.trim() });
      }
      scanSourceMode = 'google_drive';
      selectedSourceIndicatorVisible = true;
      updateScanDirectoryDisplay();
      syncAddMusicUi();
      renderGoogleDriveFolderPicker();
    }

    function handleGoogleDriveFolderShiftGesture(element: HTMLElement, event: MouseEvent | KeyboardEvent) {
      const folderId = String(element.dataset.driveFolderId ?? '').trim();
      const folderName = String(element.dataset.driveFolderName ?? 'Untitled folder').trim() || 'Untitled folder';
      if (!folderId) return false;
      if (event instanceof MouseEvent && event.shiftKey) {
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopPropagation === 'function') event.stopPropagation();
        gdriveDragGestureRowId = folderId;
        gdriveDragSelecting = true;
        gdriveDragProcessedIds.clear();
        gdriveDragProcessedIds.add(folderId);
        toggleGoogleDriveFolderSelection(folderId, folderName);
        return true;
      }
      return false;
    }

    // Confirm the Shift-built multi-selection and close the modal.
    function confirmGoogleDriveFolderSelection() {
      if (!selectedGoogleDriveFolders.length) return;
      scanSourceMode = 'google_drive';
      selectedSourceIndicatorVisible = true;
      googleDriveFiles = [];
      googleDriveFilesLoaded = false;
      updateScanDirectoryDisplay();
      renderLibraryPanel();
      syncAddMusicUi();
      closeModal(googleDriveFolderModal);
      showToast(
        selectedGoogleDriveFolders.length === 1
          ? `Google Drive folder selected: ${selectedGoogleDriveFolders[0].name || 'Selected folder'}.`
          : `${selectedGoogleDriveFolders.length} Google Drive folders selected.`,
        'success',
      );
    }

    async function openGoogleDriveFolderModal() {
      if (!canUseGoogleDriveFeature()) {
        if (googleSignedInUser()) {
          await openGoogleDriveUpgradeFlow();
        } else {
          showToast(googleDriveFeatureStatusLabel(), 'warning');
          openGoogleAuthModal();
        }
        return;
      }
      openModal(googleDriveFolderModal);
      await loadGoogleDriveFolders({
        parentId: '',
        trail: [],
      });
    }

    function cloudFolderBrowserScopeLabel(provider: CloudImportProvider) {
      const selected = selectedCloudImportFolders[provider][0] ?? null;
      return selected?.name || `All audio files in ${cloudProviderLabel(provider)}`;
    }

    function currentCloudFolder() {
      return cloudFolderTrail[cloudFolderTrail.length - 1] ?? null;
    }

    function cloudFolderBrowserPathLabel(provider: CloudImportProvider) {
      if (!cloudFolderTrail.length) return `${cloudProviderLabel(provider)} root`;
      return `${cloudProviderLabel(provider)} / ${cloudFolderTrail.map((item) => item.name).join(' / ')}`;
    }

    function formatCloudFolderItemMeta(file: Record<string, unknown>) {
      const size = formatDriveFileSize(file.size);
      const modified = formatDriveModifiedTime(file.modifiedTime);
      return [size !== '--' ? size : '', modified !== '--' ? modified : ''].filter(Boolean).join(' · ') || 'Audio file';
    }

    function cloudSearchMatches(value: string, query: string) {
      const needle = query.trim().toLowerCase();
      if (!needle) return true;
      return String(value ?? '').toLowerCase().includes(needle);
    }

    function loadCloudFolderBrowserState() {
      try {
        const raw = localStorage.getItem(cloudFolderBrowserStateKey);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const provider = 'dropbox' as const;
        const trail = Array.isArray(parsed?.[provider])
          ? (parsed[provider] as unknown[])
            .map((entry) => {
              if (!entry || typeof entry !== 'object') return null;
              const item = entry as Record<string, unknown>;
              const id = String(item.id ?? '').trim();
              const name = String(item.name ?? '').trim();
              return id ? { id, name: name || 'Untitled folder' } : null;
            })
            .filter((item): item is { id: string; name: string } => Boolean(item))
          : [];
        savedCloudFolderBrowserState[provider] = trail;
      } catch {
        savedCloudFolderBrowserState = { dropbox: [] };
      }
    }

    function saveCloudFolderBrowserState() {
      try {
        localStorage.setItem(cloudFolderBrowserStateKey, JSON.stringify(savedCloudFolderBrowserState));
      } catch {
        // ignore localStorage failures
      }
    }

    function persistCloudFolderBrowserTrail(provider: CloudImportProvider, trail: Array<{ id: string; name: string }>) {
      savedCloudFolderBrowserState[provider] = trail.map((item) => ({
        id: String(item.id ?? '').trim(),
        name: String(item.name ?? '').trim() || 'Untitled folder',
      })).filter((item) => Boolean(item.id));
      saveCloudFolderBrowserState();
    }

    function setCloudFolderStatus(message: string, state: 'idle' | 'saving' | 'success' | 'error' = 'idle') {
      const statusEl = document.getElementById('cloud-folder-status') as HTMLElement | null;
      if (!statusEl) return;
      statusEl.textContent = message;
      statusEl.dataset.state = state;
    }

    function renderCloudFolderBrowser() {
      const listEl = document.getElementById('cloud-folder-list') as HTMLElement | null;
      const sidebarEl = document.getElementById('cloud-folder-sidebar') as HTMLElement | null;
      const pathEl = document.getElementById('cloud-folder-path') as HTMLElement | null;
      const searchEl = document.getElementById('cloud-folder-search') as HTMLInputElement | null;
      const backBtn = document.getElementById('cloud-folder-back-btn') as HTMLButtonElement | null;
      const useCurrentBtn = document.getElementById('cloud-folder-use-current-btn') as HTMLButtonElement | null;
      const refreshBtn = document.getElementById('cloud-folder-refresh-btn') as HTMLButtonElement | null;
      const provider = cloudFolderBrowserProvider;
      const searchQuery = cloudFolderSearchQuery.trim();
      if (!provider) return;
      if (pathEl) pathEl.textContent = searchQuery
        ? `Search results for "${searchQuery}"`
        : cloudFolderBrowserPathLabel(provider);
      if (searchEl && searchEl.value !== cloudFolderSearchQuery) {
        searchEl.value = cloudFolderSearchQuery;
      }
      if (backBtn) backBtn.disabled = cloudFoldersBusy || cloudFolderTrail.length === 0;
      if (useCurrentBtn) {
        useCurrentBtn.disabled = cloudFoldersBusy;
        useCurrentBtn.textContent = cloudFolderTrail.length
          ? `Import "${cloudFolderTrail[cloudFolderTrail.length - 1]?.name ?? cloudProviderLabel(provider)}"`
          : `Import ${cloudProviderLabel(provider)} root`;
      }
      if (refreshBtn) {
        refreshBtn.disabled = cloudFoldersBusy;
      }
      if (!listEl || !sidebarEl) return;
      sidebarEl.innerHTML = `
        <button type="button" class="google-drive-sidebar-item ${cloudFolderTrail.length === 0 ? 'active' : ''}" data-cloud-root="true">
          <span class="google-drive-sidebar-item-title">${esc(cloudProviderLabel(provider))}</span>
          <span class="google-drive-sidebar-item-meta">Root folder</span>
        </button>
        ${cloudFolderTrail.map((folder, index) => `
          <button type="button" class="google-drive-sidebar-item ${index === cloudFolderTrail.length - 1 ? 'active' : ''}" data-cloud-jump-id="${esc(folder.id)}" data-cloud-jump-name="${esc(folder.name)}" data-cloud-jump-depth="${index}">
            <span class="google-drive-sidebar-item-title">${esc(folder.name)}</span>
            <span class="google-drive-sidebar-item-meta">${index === 0 ? 'Inside root' : `Level ${index + 1}`}</span>
          </button>
        `).join('')}
      `;
      sidebarEl.querySelector('[data-cloud-root="true"]')?.addEventListener('click', () => {
        void loadCloudFolderBrowser({
          provider,
          parentId: '',
          trail: [],
        });
      });
      sidebarEl.querySelectorAll('[data-cloud-jump-id]').forEach((button) => {
        button.addEventListener('click', () => {
          const element = button as HTMLElement;
          const folderId = String(element.dataset.cloudJumpId ?? '').trim();
          const folderName = String(element.dataset.cloudJumpName ?? '').trim() || 'Untitled folder';
          const depth = Number(element.dataset.cloudJumpDepth ?? '-1');
          if (!folderId) return;
          const trail = depth >= 0
            ? cloudFolderTrail.slice(0, depth + 1)
            : [{ id: folderId, name: folderName }];
          void loadCloudFolderBrowser({
            provider,
            parentId: folderId,
            trail,
          });
        });
      });
      if (cloudFoldersBusy || cloudFolderFilesBusy) {
        listEl.innerHTML = searchQuery
          ? `<div class="empty">Searching ${esc(cloudProviderLabel(provider))} for “${esc(searchQuery)}”…</div>`
          : `<div class="empty">Loading ${esc(cloudProviderLabel(provider))} folder contents…</div>`;
        return;
      }
      const filteredFolders = cloudFolders.filter((folder) => cloudSearchMatches(String(folder.name ?? 'Untitled folder'), searchQuery));
      const filteredFiles = cloudFolderFiles.filter((file) => {
        const name = String(file.name ?? 'Untitled');
        const mimeType = String(file.mimeType ?? '');
        return cloudSearchMatches(name, searchQuery) || cloudSearchMatches(mimeType, searchQuery);
      });
      const folderMarkup = filteredFolders.map((folder) => {
        const fid = String(folder.id ?? '');
        const fname = String(folder.name ?? 'Untitled folder');
        return `
          <div
            class="google-drive-browser-row folder"
            role="button"
            tabindex="0"
            data-cloud-folder-id="${esc(fid)}"
            data-cloud-folder-name="${esc(fname)}"
            data-cloud-open-folder="true"
            title="Click to browse"
          >
            <span class="google-drive-browser-row-icon" aria-hidden="true">📁</span>
            <span class="google-drive-browser-row-copy">
              <strong>${esc(fname)}</strong>
              <span>Click to browse this folder</span>
            </span>
            <span class="google-drive-browser-row-trailing" aria-hidden="true">›</span>
          </div>
        `;
      }).join('');
      const fileMarkup = filteredFiles.map((file) => `
        <div class="google-drive-browser-row file">
          <span class="google-drive-browser-row-icon audio" aria-hidden="true">♪</span>
          <span class="google-drive-browser-row-copy">
            <strong>${esc(String(file.name ?? 'Untitled'))}</strong>
            <span>${esc(formatCloudFolderItemMeta(file))}</span>
          </span>
        </div>
      `).join('');
      listEl.innerHTML = folderMarkup || fileMarkup
        ? `${folderMarkup}${fileMarkup}`
        : `<div class="empty">${searchQuery ? `No ${esc(cloudProviderLabel(provider))} folders or audio files match “${esc(searchQuery)}”.` : 'No folders or audio files found here.'}</div>`;
      listEl.querySelectorAll('[data-cloud-open-folder="true"]').forEach((button) => {
        button.addEventListener('click', () => {
          const element = button as HTMLElement;
          const folderId = String(element.dataset.cloudFolderId ?? '').trim();
          const folderName = String(element.dataset.cloudFolderName ?? 'Untitled folder').trim() || 'Untitled folder';
          if (!folderId) return;
          const wasSearching = Boolean(cloudFolderSearchQuery.trim());
          if (wasSearching) {
            cloudFolderSearchQuery = '';
          }
          void loadCloudFolderBrowser({
            provider,
            parentId: folderId,
            trail: wasSearching
              ? [{ id: folderId, name: folderName }]
              : [...cloudFolderTrail, { id: folderId, name: folderName }],
          });
        });
        button.addEventListener('keydown', (event) => {
          const keyboardEvent = event as KeyboardEvent;
          if (keyboardEvent.key !== 'Enter' && keyboardEvent.key !== ' ') return;
          keyboardEvent.preventDefault();
          const element = button as HTMLElement;
          const folderId = String(element.dataset.cloudFolderId ?? '').trim();
          const folderName = String(element.dataset.cloudFolderName ?? 'Untitled folder').trim() || 'Untitled folder';
          if (!folderId) return;
          const wasSearching = Boolean(cloudFolderSearchQuery.trim());
          if (wasSearching) {
            cloudFolderSearchQuery = '';
          }
          void loadCloudFolderBrowser({
            provider,
            parentId: folderId,
            trail: wasSearching
              ? [{ id: folderId, name: folderName }]
              : [...cloudFolderTrail, { id: folderId, name: folderName }],
          });
        });
      });
      if (searchEl) {
        searchEl.placeholder = cloudFoldersBusy || cloudFolderFilesBusy
          ? `Searching ${cloudProviderLabel(provider)}…`
          : 'Search folders or files';
      }
    }

    async function loadCloudFolderBrowser(options: {
      provider: CloudImportProvider;
      parentId?: string;
      trail?: Array<{ id: string; name: string }>;
      search?: string;
    }) {
      const provider = options.provider;
      const search = String(options.search ?? cloudFolderSearchQuery).trim();
      const requestSeq = ++cloudFolderSearchRequestSeq;
      cloudFolderBrowserProvider = provider;
      cloudFoldersBusy = true;
      cloudFolderFilesBusy = true;
      cloudFolderSearchQuery = search;
      cloudFolderTrail = options.trail ?? [];
      cloudFolderFiles = [];
      renderCloudFolderBrowser();
      setCloudFolderStatus(
        search
          ? `Searching ${cloudProviderLabel(provider)} for "${search}"…`
          : `Loading ${cloudProviderLabel(provider)} folders with read-only access…`,
        'saving',
      );
      appendScanLog(
        search
          ? `${cloudProviderLabel(provider)} search loading: query=${search}`
          : `${cloudProviderLabel(provider)} folders loading: parent=${String(options.parentId ?? '').trim() || 'root'}`,
        'info',
        {
          category: `${provider}-folders`,
          provider,
          parentId: String(options.parentId ?? '').trim() || null,
          search: search || null,
          trail: cloudFolderTrail,
        },
        { eventType: `${provider}_folders_loading` },
      );
      try {
        const parentId = String(options.parentId ?? '').trim();
        const query = new URLSearchParams();
        if (search) {
          query.set('search', search);
        } else if (parentId) {
          query.set('parentId', parentId);
        }
        const foldersPromise = fetch(`/api/cloud/${provider}/folders${query.toString() ? `?${query.toString()}` : ''}`);
        const filesPromise = search
          ? (() => {
            const filesQuery = new URLSearchParams();
            filesQuery.set('search', search);
            filesQuery.set('limit', '100');
            return fetch(`/api/cloud/${provider}/files?${filesQuery.toString()}`);
          })()
          : parentId
          ? (() => {
            const filesQuery = new URLSearchParams();
            filesQuery.set('folderId', parentId);
            filesQuery.set('limit', '100');
            return fetch(`/api/cloud/${provider}/files?${filesQuery.toString()}`);
          })()
          : Promise.resolve(null);
        const [foldersResponse, filesResponse] = await Promise.all([foldersPromise, filesPromise]);
        const foldersPayload = await foldersResponse.json().catch(() => ({})) as Record<string, unknown>;
        const filesPayload = filesResponse
          ? await filesResponse.json().catch(() => ({})) as Record<string, unknown>
          : {};
        if (requestSeq !== cloudFolderSearchRequestSeq) return;
        if (!foldersResponse.ok) {
          setCloudFolderStatus(
            String(foldersPayload.error ?? `Could not load ${cloudProviderLabel(provider)} folders.`),
            'error',
          );
          cloudFolders = [];
          cloudFolderFiles = [];
          appendScanLog(
            `${cloudProviderLabel(provider)} folders failed: ${String(foldersPayload.error ?? 'Could not load folders.')}`,
            'error',
            {
              category: `${provider}-folders`,
              provider,
              status: foldersResponse.status,
              payload: foldersPayload,
              search: search || null,
            },
            { eventType: `${provider}_folders_failed` },
          );
          return;
        }
        if (filesResponse && !filesResponse.ok) {
          setCloudFolderStatus(
            String(filesPayload.error ?? `Could not load ${cloudProviderLabel(provider)} files.`),
            'error',
          );
          cloudFolders = Array.isArray(foldersPayload.folders) ? foldersPayload.folders as Record<string, unknown>[] : [];
          cloudFolderFiles = [];
          appendScanLog(
            `${cloudProviderLabel(provider)} files failed: ${String(filesPayload.error ?? 'Could not load files.')}`,
            'error',
            {
              category: `${provider}-files`,
              provider,
              parentId: parentId || null,
              status: filesResponse.status,
              payload: filesPayload,
              search: search || null,
            },
            { eventType: `${provider}_files_failed` },
          );
          return;
        }
        cloudFolders = Array.isArray(foldersPayload.folders) ? foldersPayload.folders as Record<string, unknown>[] : [];
        cloudFolderFiles = filesResponse && Array.isArray(filesPayload.files) ? filesPayload.files as Record<string, unknown>[] : [];
        setCloudFolderStatus(
          search
            ? `Showing ${cloudFolders.length} folders and ${cloudFolderFiles.length} audio files matching "${search}".`
            : `Showing ${cloudFolders.length} folders and ${cloudFolderFiles.length} audio files. ${cloudProviderLabel(provider)} only uses read access.`,
          'success',
        );
        appendScanLog(
          search
            ? `${cloudProviderLabel(provider)} search loaded: folders=${cloudFolders.length} files=${cloudFolderFiles.length} query=${search}`
            : `${cloudProviderLabel(provider)} folders loaded: folders=${cloudFolders.length} files=${cloudFolderFiles.length} parent=${parentId || 'root'}`,
          'success',
          {
            category: `${provider}-folders`,
            provider,
            parentId: parentId || null,
            count: cloudFolders.length,
            fileCount: cloudFolderFiles.length,
            search: search || null,
          },
          { eventType: `${provider}_folders_loaded` },
        );
      } catch (error) {
        if (requestSeq !== cloudFolderSearchRequestSeq) return;
        cloudFolders = [];
        cloudFolderFiles = [];
        setCloudFolderStatus(error instanceof Error ? error.message : String(error), 'error');
        appendScanLog(
          search
            ? `${cloudProviderLabel(provider)} search exception: ${error instanceof Error ? error.message : String(error)}`
            : `${cloudProviderLabel(provider)} folders exception: ${error instanceof Error ? error.message : String(error)}`,
          'error',
          {
            category: `${provider}-folders`,
            provider,
            parentId: String(options.parentId ?? '').trim() || null,
            search: search || null,
          },
          { eventType: `${provider}_folders_exception` },
        );
      } finally {
        if (requestSeq !== cloudFolderSearchRequestSeq) return;
        cloudFoldersBusy = false;
        cloudFolderFilesBusy = false;
        if (cloudFolderBrowserProvider) {
          persistCloudFolderBrowserTrail(cloudFolderBrowserProvider, cloudFolderTrail);
        }
        renderCloudFolderBrowser();
      }
    }

    async function openCloudFolderModal(provider: CloudImportProvider) {
      if (!cloudProviderConfigured(provider)) {
        showToast(`${cloudProviderLabel(provider)} is not configured yet.`, 'warning');
        void startCloudSignIn(provider);
        return;
      }
      cloudFolderBrowserProvider = provider;
      cloudFolderSearchQuery = '';
      cloudFolderTrail = savedCloudFolderBrowserState[provider]?.length
        ? [...savedCloudFolderBrowserState[provider]]
        : [];
      openModal(cloudFolderModal);
      await loadCloudFolderBrowser({
        provider,
        parentId: cloudFolderTrail[cloudFolderTrail.length - 1]?.id ?? '',
        trail: [...cloudFolderTrail],
      });
    }

    async function importCloudFolderFromBrowser() {
      const provider = cloudFolderBrowserProvider;
      if (!provider) return;
      const current = currentCloudFolder();
      selectedCloudImportFolders[provider] = current ? [{ id: current.id, name: current.name }] : [];
      persistCloudFolderBrowserTrail(provider, cloudFolderTrail);
      scanSourceMode = provider;
      selectedSourceIndicatorVisible = true;
      updateScanDirectoryDisplay();
      syncAddMusicUi();
      closeModal(cloudFolderModal);
      await importCloudLibrary(provider, {
        folderId: current?.id || null,
        folderName: current?.name || null,
      });
    }

    function formatDriveFileSize(value: unknown): string {
      const bytes = Number(value);
      if (!Number.isFinite(bytes) || bytes <= 0) return '--';
      const units = ['B', 'KB', 'MB', 'GB', 'TB'];
      let size = bytes;
      let unitIndex = 0;
      while (size >= 1024 && unitIndex < units.length - 1) {
        size /= 1024;
        unitIndex += 1;
      }
      return `${size >= 100 || unitIndex === 0 ? Math.round(size) : size.toFixed(1)} ${units[unitIndex]}`;
    }

    function formatDriveModifiedTime(value: unknown): string {
      const raw = String(value ?? '').trim();
      if (!raw) return '--';
      const parsed = new Date(raw);
      if (Number.isNaN(parsed.getTime())) return raw;
      return parsed.toLocaleString();
    }

    async function loadGoogleDriveFiles(options: { limit?: number; quiet?: boolean } = {}) {
      if (!canUseGoogleDriveFeature()) {
        setGoogleDriveImportStatus(googleDriveFeatureStatusLabel(), 'error');
        return;
      }
      if (googleDriveFilesBusy) return;
      googleDriveFilesBusy = true;
      const { limit = 100, quiet = false } = options;
      const button = document.getElementById('google-drive-preview-btn') as HTMLButtonElement | null;
      if (button) {
        button.disabled = true;
        button.textContent = 'Loading…';
      }
      if (!quiet) {
        setGoogleDriveImportStatus(`Loading Google Drive audio files from ${selectedGoogleDriveFolderLabel()}…`, 'saving');
      }
      appendScanLog(
        `Google Drive preview started: scope=${selectedGoogleDriveFolderLabel()} limit=${limit}`,
        'info',
        {
          category: 'google-drive-preview',
          folderId: selectedGoogleDriveFolders[0]?.id || null,
          limit,
        },
        { eventType: 'google_drive_preview_started' },
      );
      try {
        const query = new URLSearchParams({ limit: String(limit) });
        if (selectedGoogleDriveFolders[0]?.id) query.set('folderId', selectedGoogleDriveFolders[0].id);
        const response = await fetch(`/api/google-drive/files?${query.toString()}`);
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) {
          setGoogleDriveImportStatus(String(payload.error ?? 'Could not load Google Drive files.'), 'error');
          appendScanLog(
            `Google Drive preview failed: ${String(payload.error ?? 'Could not load Drive files.')}`,
            'error',
            {
              category: 'google-drive-preview',
              status: response.status,
              payload,
            },
            { eventType: 'google_drive_preview_failed' },
          );
          return;
        }
        googleDriveFiles = Array.isArray(payload.files) ? payload.files as Record<string, unknown>[] : [];
        googleDriveFilesLoaded = true;
        renderLibraryPanel();
        setGoogleDriveImportStatus(
          googleDriveFiles.length
            ? `Loaded ${googleDriveFiles.length} Google Drive audio files from ${selectedGoogleDriveFolderLabel()}.`
            : `No Google Drive audio files were returned for ${selectedGoogleDriveFolderLabel()}.`,
          'success',
        );
        appendScanLog(
          `Google Drive preview loaded: count=${googleDriveFiles.length} scope=${selectedGoogleDriveFolderLabel()}`,
          'success',
          {
            category: 'google-drive-preview',
            count: googleDriveFiles.length,
            nextPageToken: payload.nextPageToken ?? null,
          },
          { eventType: 'google_drive_preview_loaded' },
        );
      } catch (error) {
        setGoogleDriveImportStatus(error instanceof Error ? error.message : String(error), 'error');
        appendScanLog(
          `Google Drive preview exception: ${error instanceof Error ? error.message : String(error)}`,
          'error',
          {
            category: 'google-drive-preview',
            folderId: selectedGoogleDriveFolders[0]?.id || null,
          },
          { eventType: 'google_drive_preview_exception' },
        );
      } finally {
        googleDriveFilesBusy = false;
        const nextButton = document.getElementById('google-drive-preview-btn') as HTMLButtonElement | null;
        if (nextButton) {
          nextButton.disabled = false;
          nextButton.textContent = googleDriveFilesLoaded ? 'Refresh Drive Files' : 'Preview Drive Files';
        }
      }
    }

    async function submitSpotifyCredentials(mode: 'save' | 'test-current') {
      if (spotifySettingsBusy) return;
      spotifySettingsBusy = true;
      const saveBtn = document.getElementById('spotify-save-test-btn') as HTMLButtonElement | null;
      const testBtn = document.getElementById('spotify-test-saved-btn') as HTMLButtonElement | null;
      const clientIdInput = document.getElementById('spotify-client-id') as HTMLInputElement | null;
      const clientSecretInput = document.getElementById('spotify-client-secret') as HTMLInputElement | null;
      const previousSaveLabel = saveBtn?.textContent ?? 'Save & Test';
      const previousTestLabel = testBtn?.textContent ?? 'Test Saved';
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = mode === 'save' ? 'Saving…' : previousSaveLabel;
      }
      if (testBtn) {
        testBtn.disabled = true;
        testBtn.textContent = mode === 'test-current' ? 'Testing…' : previousTestLabel;
      }
      setSpotifyUiStatus(mode === 'save' ? 'Saving Spotify credentials and testing them…' : 'Testing saved Spotify credentials…', 'saving');
      try {
        const body = mode === 'save'
          ? {
              clientId: clientIdInput?.value.trim() ?? '',
              clientSecret: clientSecretInput?.value.trim() ?? '',
              save: true,
              test: true,
            }
          : { test: true };
        const response = await fetch('/api/settings/spotify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        const spotify = payload.spotify && typeof payload.spotify === 'object' ? payload.spotify as Record<string, unknown> : null;
        if (!response.ok) {
          const testResult = spotify?.test && typeof spotify.test === 'object' ? spotify.test as Record<string, unknown> : null;
          setSpotifyUiStatus(String(testResult?.message ?? payload.error ?? 'Spotify credential test failed.'), 'error');
          return;
        }
        const testResult = spotify?.test && typeof spotify.test === 'object' ? spotify.test as Record<string, unknown> : null;
        if (mode === 'save' && clientSecretInput) clientSecretInput.value = '';
        setSpotifyUiStatus(String(testResult?.message ?? 'Spotify credentials look good.'), 'success');
        showToast('Spotify credentials updated.', 'success');
        await loadRuntimeHealth();
      } catch (error) {
        setSpotifyUiStatus(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        spotifySettingsBusy = false;
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save & Test';
        }
        if (testBtn) {
          testBtn.disabled = false;
          testBtn.textContent = 'Test Saved';
        }
      }
    }

    function updateScanDirectoryDisplay() {
      if (!scanPreflightEl) return;
      const renderDismissibleSelectedSource = (message: string) => {
        if (dismissedSelectedSourceLabel === message) {
          scanPreflightEl.textContent = '';
          return;
        }
        scanPreflightEl.innerHTML = `${esc(message)} <button type="button" class="scan-preflight-dismiss" id="scan-preflight-dismiss-btn" aria-label="Dismiss selected source label">Dismiss</button>`;
      };
      if (scanSourceMode === 'google_drive') {
        renderDismissibleSelectedSource(`Google Drive source: ${selectedGoogleDriveFolderLabel()}`);
        syncSelectedSourceIndicator();
        return;
      }
      if (scanSourceMode === 'dropbox') {
        const selected = selectedCloudImportFolders[scanSourceMode][0] ?? null;
        renderDismissibleSelectedSource(`${cloudProviderLabel(scanSourceMode)} source: ${selected?.name || `All audio files in ${cloudProviderLabel(scanSourceMode)}`}`);
        syncSelectedSourceIndicator();
        return;
      }
      const directory = scanDirectoryEl?.value.trim() ?? '';
      if (!directory) {
        dismissedSelectedSourceLabel = '';
        scanPreflightEl.textContent = 'Choose a music source to add tracks.';
        syncSelectedSourceIndicator();
        return;
      }
      renderDismissibleSelectedSource(`Music folder: ${localSourceLabel()}`);
      syncSelectedSourceIndicator();
    }

    function openAddMusicSourceModal() {
      openModal(addMusicSourceModal);
    }

    async function chooseLocalMusicSource() {
      scanSourceMode = 'local';
      selectedSourceIndicatorVisible = true;
      closeModal(addMusicSourceModal);
      syncAddMusicUi();
      await pickDirectoryAndPrefill();
    }

    async function chooseGoogleDriveMusicSource() {
      scanSourceMode = 'google_drive';
      selectedSourceIndicatorVisible = true;
      closeModal(addMusicSourceModal);
      syncAddMusicUi();
      updateScanDirectoryDisplay();
      await openGoogleDriveFolderModal();
    }

    async function chooseCloudMusicSource(provider: CloudImportProvider) {
      scanSourceMode = provider;
      selectedSourceIndicatorVisible = true;
      closeModal(addMusicSourceModal);
      syncAddMusicUi();
      updateScanDirectoryDisplay();
      await openCloudFolderModal(provider);
    }

    function setListDensity(density: string) {
      const normalized = density === 'compact' ? 'compact' : 'comfortable';
      document.body.dataset.listDensity = normalized;
      if (listDensityEl) listDensityEl.value = normalized;
      try {
        localStorage.setItem(listDensityKey, normalized);
      } catch {
        /* ignore */
      }
    }

    async function pickDirectoryAndPrefill() {
      if (!adapter.supportsNativeFolderPicker) return;
      const directory = await adapter.pickDirectory();
      if (!directory) return;
      scanSourceMode = 'local';
      selectedSourceIndicatorVisible = true;
      scanDirectoryEl.value = directory;
      updateScanDirectoryDisplay();
      syncAddMusicUi();
      pushRecentDirectory(directory);
      await preflightDirectory(directory);
      showToast('Music folder selected.', 'success');
    }

    function openPanel(panel: 'track' | 'sets' | 'library' | 'activity') {
      const nextPanel = !isDebugFlavor && panel === 'activity' ? 'track' : panel;
      document.querySelector<HTMLElement>(`.panel-tab[data-panel="${nextPanel}"]`)?.click();
    }

    function openModal(modal: HTMLElement | null) {
      if (!modal) return;
      const closeTimer = modalCloseTimers.get(modal);
      if (closeTimer) {
        window.clearTimeout(closeTimer);
        modalCloseTimers.delete(modal);
      }
      modal.classList.remove('closing');
      modal.classList.add('open');
      modal.setAttribute('aria-hidden', 'false');
    }

    function hasOpenModal() {
      return Boolean(document.querySelector('.modal.open, .modal.closing'));
    }

    function closeModal(modal: HTMLElement | null) {
      if (!modal) return;
      const existingTimer = modalCloseTimers.get(modal);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }
      modal.classList.add('closing');
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'false');
      const timer = window.setTimeout(() => {
        modal.classList.remove('closing');
        modal.setAttribute('aria-hidden', 'true');
        modalCloseTimers.delete(modal);
        if (!hasOpenModal()) ensureActiveTrackSelection();
      }, 180);
      modalCloseTimers.set(modal, timer);
    }

    function renderArtworkCandidatesModal() {
      if (!artworkCandidatesListEl) return;
      const candidates = artworkCandidateModalCandidates;
      if (!candidates.length) {
        artworkCandidatesListEl.innerHTML = '<div class="empty">No alternate artwork candidates were found for this album.</div>';
        return;
      }
      artworkCandidatesListEl.innerHTML = `
        <div class="artwork-candidates-grid">
          ${candidates.map((candidate, index) => `
            <button
              type="button"
              class="artwork-candidate-choice ${candidate.url === artworkCandidateModalCurrentUrl ? 'active' : ''}"
              data-artwork-choice-index="${index}"
              data-artwork-url="${esc(candidate.url)}"
              data-artwork-label="${esc(candidate.label)}"
              data-artwork-provider="${esc(candidate.provider)}"
              data-artwork-source="${esc(candidate.source)}"
            >
              <img src="${esc(candidate.url)}" alt="${esc(candidate.label)}" />
              <div class="artwork-candidate-choice-copy">
                <strong>${esc(candidate.label)}</strong>
                <span>${esc(candidate.provider)}${candidate.width && candidate.height ? ` · ${candidate.width}x${candidate.height}` : ''}</span>
              </div>
            </button>
          `).join('')}
        </div>
      `;
    }

    function openArtworkCandidatesModal() {
      if (!artworkCandidatesModal || !artworkCandidateModalTrackId || !artworkCandidateModalCandidates.length) return;
      if (artworkCandidatesTitleEl) {
        artworkCandidatesTitleEl.textContent = `Choose Album Image${artworkCandidateModalTrackLabel ? ` · ${artworkCandidateModalTrackLabel}` : ''}`;
      }
      if (artworkCandidatesSubtitleEl) {
        artworkCandidatesSubtitleEl.textContent = 'Select the image that should apply to this album group.';
      }
      renderArtworkCandidatesModal();
      openModal(artworkCandidatesModal);
    }

    async function applyArtworkCandidate(candidateUrl: string, candidateLabel: string, candidateProvider: string) {
      if (!artworkCandidateModalTrackId) return;
      await saveTrackMetadata(artworkCandidateModalTrackId, {
        album_art_url: candidateUrl,
        album_art_source: 'manual_selected',
        album_art_confidence: 100,
        album_art_review_status: 'approved',
        album_art_review_notes: `selected from artwork candidates${candidateProvider ? ` (${candidateProvider})` : ''}`,
      });
      closeModal(artworkCandidatesModal);
      showToast(`Selected ${candidateLabel} applied to this album.`, 'success');
    }

    function syncCommandPaletteSelection() {
      if (!commandPaletteList) return;
      commandPaletteList.querySelectorAll<HTMLElement>('.command-palette-item[data-command-index]').forEach((button) => {
        const active = Number(button.dataset.commandIndex ?? -1) === commandPaletteActiveIndex;
        button.classList.toggle('active', active);
        if (active) button.scrollIntoView({ block: 'nearest' });
      });
    }

    function renderCommandPalette(query = '') {
      if (!commandPaletteList) return;
      if (!setsLoaded) {
        void loadSets().then(() => {
          if (commandPaletteModal?.classList.contains('open') && setsLoaded) renderCommandPalette(commandPaletteInput?.value ?? '');
        }).catch(() => undefined);
      }
      const normalized = normalizeText(query);
      const bpmQuery = (() => {
        const trimmed = String(query ?? '').trim().toLowerCase();
        if (!trimmed) return null;
        const rangeMatch = trimmed.match(/^bpm\s*:\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/)
          || trimmed.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
        if (rangeMatch) {
          const min = Number(rangeMatch[1]);
          const max = Number(rangeMatch[2]);
          if (Number.isFinite(min) && Number.isFinite(max)) {
            return { min: Math.min(min, max), max: Math.max(min, max), exact: false };
          }
        }
        const exactMatch = trimmed.match(/^bpm\s*:\s*(\d+(?:\.\d+)?)$/) || trimmed.match(/^(\d+(?:\.\d+)?)$/);
        if (exactMatch) {
          const value = Number(exactMatch[1]);
          if (Number.isFinite(value)) {
            return { min: value - 0.5, max: value + 0.5, exact: true };
          }
        }
        return null;
      })();
      const commands: Array<{ label: string; meta: string; run: () => void }> = [
        { label: 'Add Music', meta: 'Import', run: () => openAddMusicSourceModal() },
        { label: 'Start Import', meta: 'Import', run: () => void triggerScan() },
        { label: 'View New Tracks', meta: 'Filter', run: () => setActiveQuickFilter('new') },
        { label: 'Needs Attention', meta: 'Review', run: () => startReviewMode('attention') },
        { label: 'Review Missing Art', meta: 'Review', run: () => startReviewMode('art') },
        { label: 'Review Missing Key', meta: 'Review', run: () => startReviewMode('key') },
        { label: 'Review Unreadable Files', meta: 'Review', run: () => startReviewMode('decode') },
        { label: 'Open Settings', meta: 'Panel', run: () => openPanel('library') },
        { label: 'Open Playlists', meta: 'Panel', run: () => openPanel('sets') },
        { label: 'Focus Search', meta: 'Navigation', run: () => searchEl.focus() },
        { label: 'Show Keyboard Shortcuts', meta: 'Help', run: () => openModal(shortcutsModal) },
        { label: 'Clear Filters', meta: 'Filter', run: () => {
          searchEl.value = '';
          bpmMinEl.value = '';
          bpmMaxEl.value = '';
          keyFilterEl.value = '';
          if (showOnlyNoBpmEl) showOnlyNoBpmEl.checked = false;
          activeQuickFilter = '';
          renderQuickFilters();
          void loadTracks();
        } },
      ];
      if (isDebugFlavor) {
        commands.splice(8, 0, { label: 'Open Activity', meta: 'Panel', run: () => openPanel('activity') });
      }
      commands.push(...paletteFeatureCommands());
      const trackResults = tracks
        .filter((track) => {
          const matchesText = !normalized || normalizeText(`${track.artist ?? ''} ${track.title ?? ''} ${albumNameFor(track)}`).includes(normalized);
          if (matchesText) return true;
          if (!bpmQuery) return false;
          const bpm = Number(track.effective_bpm ?? track.bpm ?? 0);
          return Number.isFinite(bpm) && bpm >= bpmQuery.min && bpm <= bpmQuery.max;
        })
        .slice(0, 8)
        .map((track) => ({
          label: `${String(track.artist ?? 'Unknown Artist')} - ${String(track.title ?? 'Untitled')}`,
          meta: `${displayBpm(track.effective_bpm, track.id as number)} BPM${albumNameFor(track) ? ` · ${albumNameFor(track)}` : ''}`,
          kind: 'track' as const,
          run: () => {
            openPanel('track');
            setKeyboardPane('list', { focus: true });
            void selectTrack(String(track.id), true, true);
          },
        }));
      const artistResults = [...new Set(
        tracks
          .map((track) => String(track.artist ?? '').trim())
          .filter(Boolean)
          .filter((artist) => !normalized || normalizeText(artist).includes(normalized)),
      )]
        .slice(0, 6)
        .map((artist) => ({
          label: artist,
          meta: `${artistAlbums(artist).length} albums · Artist`,
          kind: 'artist' as const,
          run: () => {
            openPanel('track');
            navigateLibrary('artist', artist);
          },
        }));
      const results = (
        bpmQuery
          ? [...trackResults]
          : [...commands.map((item) => ({ ...item, kind: 'command' as const })), ...artistResults, ...trackResults]
      )
        .filter((item) => !normalized || bpmQuery || normalizeText(`${item.label} ${item.meta}`).includes(normalized))
        .slice(0, 12);
      commandPaletteResults = results;
      commandPaletteActiveIndex = Math.min(commandPaletteActiveIndex, Math.max(0, results.length - 1));
      commandPaletteList.hidden = results.length === 0;
      commandPaletteList.innerHTML = results.map((item, index) => `
        <button type="button" class="command-palette-item ${index === commandPaletteActiveIndex ? 'active' : ''}" data-command-index="${index}">
          <strong>${esc(item.label)}</strong>
          <span>${esc(item.meta)}</span>
        </button>
      `).join('');
      commandPaletteList.querySelectorAll<HTMLElement>('.command-palette-item[data-command-index]').forEach((button) => {
        button.addEventListener('click', () => {
          const item = commandPaletteResults[Number(button.dataset.commandIndex ?? -1)];
          if (!item) return;
          closeModal(commandPaletteModal);
          item.run();
        });
        button.addEventListener('mouseenter', () => {
          commandPaletteActiveIndex = Number(button.dataset.commandIndex ?? 0);
          syncCommandPaletteSelection();
        });
      });
      syncCommandPaletteSelection();
    }

    function trackNeedsAttention(track: Record<string, unknown>): boolean {
      return !track.album_art_url || !track.effective_key || !track.spotify_id || isLowBitrate(track) || String(track.decode_failed ?? '') === 'true';
    }

    function detailMode(trackId: number): 'overview' | 'match' {
      const mode = detailModeByTrackId[trackId];
      return mode === 'match' ? 'match' : 'overview';
    }

    function setDetailMode(trackId: number, mode: 'overview' | 'match') {
      detailModeByTrackId[trackId] = mode;
    }

    function trackSubtitleParts(track: Record<string, unknown>): string[] {
      const parts: string[] = [];
      const genrePill = genrePillMarkup(track, preferences.genreDisplay, { pendingLookup: isGenreLookupPending(track) });
      if (genrePill) parts.push(genrePill);
      if (preferences.listShowAlbum && albumNameFor(track)) {
        parts.push(`<button type="button" class="nav-link inline subtle" data-nav-kind="album" data-nav-value="${esc(albumNameFor(track))}" data-nav-artist="${esc(track.artist ?? '')}">${esc(albumNameFor(track))}</button>`);
      }
      if (preferences.listShowBitrate) parts.push(formatBitrate(track.bitrate));
      if (preferences.listShowTags && Array.isArray(track.custom_tags) && track.custom_tags.length) parts.push(esc((track.custom_tags as string[]).join(', ')));
      if (preferences.listShowBpmSource && track.bpm_source) parts.push(`BPM ${esc(track.bpm_source)}`);
      if (preferences.listShowSourcePath) parts.push(esc(trackSourceSummary(track)));
      return parts;
    }

    function trackSourceSummary(track: Record<string, unknown>): string {
      const sources = Array.isArray(track.sources) ? track.sources as Record<string, unknown>[] : [];
      if (!sources.length) return String(track.path ?? '');
      const labels = [...new Set(sources.map((source) => String(source.label ?? '').trim()).filter(Boolean))];
      const localPath = sources.find((source) => String(source.kind ?? '') === 'local' && String(source.path ?? '').trim())?.path;
      if (labels.length === 1) {
        return localPath ? `${labels[0]} · ${String(localPath)}` : labels[0];
      }
      return `${labels.join(' + ')} · ${sources.length} sources`;
    }

    function trackSourcesMarkup(track: Record<string, unknown>): string {
      const sources = Array.isArray(track.sources) ? track.sources as Record<string, unknown>[] : [];
      if (!sources.length) return '<span class="chip subtle">Unknown source</span>';
      return sources.map((source) => {
        const kind = String(source.kind ?? '');
        const label = String(source.label ?? kind ?? 'Source');
        const path = String(source.path ?? '').trim();
        const title = path ? `${label}: ${path}` : label;
        const chipClass = kind === 'google_drive' ? 'warn' : 'success';
        return `<span class="chip ${chipClass}" title="${esc(title)}">${esc(label)}</span>`;
      }).join('');
    }

    function trackSourceDetailMarkup(track: Record<string, unknown>): string {
      if (!isDebugFlavor) return '';
      const sources = Array.isArray(track.sources) ? track.sources as Record<string, unknown>[] : [];
      const sourcePreference = String(track.source_preference ?? '').trim();
      const canPreferDriveSource = hasProFeatures;
      if (!sources.length) {
        return `<div class="scan-preflight">Source path: ${esc(String(track.path ?? ''))}</div>`;
      }
      return `
        <div class="scan-preflight"><strong>Sources</strong></div>
        <div class="chips">
          <button type="button" class="chip nav-chip ${sourcePreference === 'local' ? 'active' : ''}" id="prefer-local-source-btn">Prefer Local</button>
          ${canPreferDriveSource ? `<button type="button" class="chip nav-chip ${sourcePreference === 'google_drive' ? 'active' : ''}" id="prefer-drive-source-btn">Prefer Google Drive</button>` : ''}
          <button type="button" class="chip nav-chip ${!sourcePreference ? 'active' : ''}" id="clear-source-preference-btn">Auto</button>
        </div>
        <div class="suggestions compact">
          ${sources.map((source) => `
            <div class="suggestion compact">
              <strong>${esc(String(source.label ?? 'Source'))}</strong><br>
              <small>${esc(String(source.path ?? 'No path available'))}</small>
            </div>
          `).join('')}
        </div>
      `;
    }

    function rowMetricTemplate(track: Record<string, unknown>): string {
      const metrics: string[] = [];
      metrics.push(`
        <div class="bpm-cell row-metric" data-track-id="${track.id}" title="Click to cycle BPM multiplier">
          <strong>${displayBpm(track.effective_bpm, track.id as number)}</strong>
          <span>BPM${getMult(track.id as number) !== 1 ? `<em class="mult-badge">${getMult(track.id as number) === 2 ? '×2' : '½×'}</em>` : ''}</span>
        </div>
      `);
      if (preferences.listShowKey) metrics.push(`<div class="row-metric"><strong><span class="compat-dot" aria-hidden="true"></span>${esc(track.effective_key ?? '--')}</strong><span>Key</span></div>`);
      if (preferences.listShowLength) metrics.push(`<div class="row-metric"><strong>${formatDuration(track.duration)}</strong><span>Length</span></div>`);
      if (preferences.listShowRecent && recentNewTrackIds.has(Number(track.id))) metrics.push(`<div class="row-metric row-metric-accent"><strong>New</strong><span>Added now</span></div>`);
      while (metrics.length < 3) metrics.push('<div class="row-metric row-metric-empty"></div>');
      return metrics.slice(0, 3).join('');
    }

    function isLowBitrate(track: Record<string, unknown>): boolean {
      const bitrate = Number(track.bitrate ?? 0);
      return Number.isFinite(bitrate) && bitrate > 0 && bitrate < 192;
    }

    function isHighBitrate(track: Record<string, unknown>): boolean {
      const bitrate = Number(track.bitrate ?? 0);
      return Number.isFinite(bitrate) && bitrate > 192;
    }

    function isPendingGoogleDriveRecognition(track: Record<string, unknown>): boolean {
      const path = String(track.path ?? '').trim();
      const analysisStatus = String(track.analysis_status ?? '').trim();
      return path.startsWith('gdrive:') && analysisStatus === 'google_drive_metadata';
    }

    function isGoogleDriveTrack(track: Record<string, unknown>): boolean {
      return String(track.path ?? '').trim().startsWith('gdrive:');
    }

    function googleDriveRecognitionSummary() {
      const pendingGlobal = tracks.filter((track) => isGoogleDriveTrack(track) && isPendingGoogleDriveRecognition(track)).length;
      if (googleDriveImportStageTotal > 0) {
        const pending = Math.min(googleDriveImportStageTotal, pendingGlobal);
        const failed = Math.min(googleDriveImportStageTotal, Math.max(0, googleDriveImportFailedCount));
        const recognized = Math.max(0, googleDriveImportStageTotal - pending - failed);
        return { recognized, pending, failed };
      }
      return {
        recognized: tracks.filter((track) => isGoogleDriveTrack(track) && !isPendingGoogleDriveRecognition(track)).length,
        pending: pendingGlobal,
        failed: Math.max(0, googleDriveImportFailedCount),
      };
    }

    function matchesQuickFilter(track: Record<string, unknown>): boolean {
      switch (activeQuickFilter) {
        case 'new':
          return recentNewTrackIds.has(Number(track.id));
        case 'missing-art':
          return !track.album_art_url;
        case 'missing-key':
          return !track.effective_key;
        case 'high-bitrate':
          return isHighBitrate(track);
        case 'decode-failed':
          return String(track.decode_failed ?? '') === 'true';
        case 'spotify-missing':
          return !track.spotify_id;
        case 'ignored':
          return Boolean(track.ignored);
        case 'needs-attention':
          return trackNeedsAttention(track);
        default:
          return true;
      }
    }

    function activeQuickFilterLabel(): string {
      switch (activeQuickFilter) {
        case 'new': return 'New tracks';
        case 'missing-art': return 'Missing art';
        case 'missing-key': return 'Missing key';
        case 'high-bitrate': return 'High bitrate';
        case 'decode-failed': return 'Unreadable';
        case 'spotify-missing': return 'No Spotify';
        case 'ignored': return 'Ignored';
        case 'needs-attention': return 'Needs attention';
        default: return '';
      }
    }

    function renderQuickFilters() {
      quickFilterBarEl?.querySelectorAll<HTMLElement>('.quick-filter-btn[data-filter]').forEach((button) => {
        const filter = button.dataset.filter ?? '';
        button.classList.toggle('active', activeQuickFilter === filter);
      });
      if (quickFilterNewBtn) {
        quickFilterNewBtn.textContent = recentNewTrackIds.size ? `New (${recentNewTrackIds.size})` : 'New';
        quickFilterNewBtn.disabled = recentNewTrackIds.size === 0;
      }
      renderFilterBar();
    }

    function setActiveQuickFilter(filter: string) {
      activeQuickFilter = activeQuickFilter === filter ? '' : filter;
      renderQuickFilters();
      renderList(tracks);
      if (selectedDetailTrackId != null) {
        void refreshSelectedTrackRecommendations({ resetPage: true });
      }
    }

    function matchesSearchQuery(track: Record<string, unknown>, query: string): boolean {
      return matchesTrackSearchQuery(track, query, { duplicateTrackIds });
    }

    function matchesMainPaneFilters(track: Record<string, unknown>): boolean {
      if (!matchesSearchQuery(track, searchEl.value.trim())) return false;

      const effectiveBpm = Number(track.effective_bpm ?? 0);
      const bpmMin = bpmMinEl.value ? Number(bpmMinEl.value) : null;
      const bpmMax = bpmMaxEl.value ? Number(bpmMaxEl.value) : null;
      if (bpmMin != null && Number.isFinite(bpmMin) && effectiveBpm < bpmMin) return false;
      if (bpmMax != null && Number.isFinite(bpmMax) && effectiveBpm > bpmMax) return false;

      const keyFilterValue = keyFilterEl.value.trim();
      if (keyFilterValue && !matchesKeyFilter(track.effective_key ?? '', keyFilterValue)) return false;
      if (activeGenreFilter && !matchesGenreFilter(track, activeGenreFilter)) return false;

      if (showOnlyNoBpmEl?.checked && hasBpm(track)) return false;
      if (!showPendingGoogleDriveImportsEl?.checked && isPendingGoogleDriveRecognition(track)) return false;
      if (hideUnknownArtistsEl.checked && isUnknownArtistName(track.artist)) return false;
      return true;
    }

    function visibleTracks(items: Record<string, unknown>[]) {
      const filtered = [...items]
        .filter((track) => matchesMainPaneFilters(track))
        .filter((track) => matchesBrowseScope(track))
        .filter((track) => matchesQuickFilter(track))
        .filter((track) => showOnlyNoBpmEl?.checked ? !hasBpm(track) : true)
        .filter((track) => {
          if (!hideDuplicateCopiesEl?.checked) return true;
          const trackId = Number(track.id);
          if (!Number.isFinite(trackId)) return true;
          if (!duplicateTrackIds.has(trackId)) return true;
          return duplicateRepresentativeTrackIds.has(trackId);
        });
      return filtered.sort(compareTracks);
    }

    function visibleTracksOrdered(): Record<string, unknown>[] {
      return visibleTracks(tracks);
    }

    function setKeyboardPane(pane: 'list' | 'detail', options?: { focus?: boolean }) {
      activeKeyboardPane = pane;
      listEl.classList.toggle('keyboard-active', pane === 'list');
      detailEl.classList.toggle('keyboard-active', pane === 'detail');
      if (pane === 'list') syncActiveTrackRowHighlight();
      if (options?.focus) {
        const target = pane === 'list' ? listEl : detailEl;
        target.focus({ preventScroll: pane === 'list' });
      }
    }

    function syncActiveTrackRowHighlight() {
      listEl.querySelectorAll<HTMLElement>('.row[data-id]').forEach((row) => {
        row.classList.toggle('active', Number(row.dataset.id ?? 0) === activeTrackId);
      });
    }

    function ensureActiveTrackSelection() {
      if (hasOpenModal() || !tracks.length) return;
      const currentTrackStillExists = activeTrackId != null && tracks.some((track) => Number(track.id) === activeTrackId);
      if (currentTrackStillExists) {
        setKeyboardPane('list');
        syncActiveTrackRowHighlight();
        return;
      }
      const firstVisibleTrack = visibleTracksOrdered()[0] ?? tracks[0];
      if (!firstVisibleTrack) return;
      setKeyboardPane('list');
      void selectTrack(String(firstVisibleTrack.id), false, true);
    }

    function returnToSongsPane() {
      requestAnimationFrame(() => {
        ensureActiveTrackSelection();
        setKeyboardPane('list', { focus: true });
      });
    }

    function activeTrack(): Record<string, unknown> | null {
      return activeTrackId == null ? null : tracks.find((track) => Number(track.id) === activeTrackId) ?? null;
    }

    function filteredNextTracksFor(trackId: number): Record<string, unknown>[] {
      const source = nextTracksByTrackId[trackId] ?? [];
      return source.filter((item) => {
        if ((hideUnknownArtistsEl.checked || !includeUnknownArtistsInNextTracks) && isUnknownArtistName(item.artist)) {
          return false;
        }
        if (activeQuickFilter === 'high-bitrate' && !isHighBitrate(item)) {
          return false;
        }
        return true;
      });
    }

    function nextTracksEmptyMessage() {
      if (activeQuickFilter === 'high-bitrate') return 'No compatible high-bitrate tracks found.';
      if (hideUnknownArtistsEl.checked || !includeUnknownArtistsInNextTracks) {
        return 'No compatible known-artist tracks found.';
      }
      return 'No compatible tracks found.';
    }

    function bindSuggestionCards(root: ParentNode) {
      root.querySelectorAll('.suggestion[data-track-id]').forEach((card) => {
        card.addEventListener('click', () => selectTrack((card as HTMLElement).dataset.trackId!, true));
      });
      bindLibraryNavLinks(root);
    }

    function renderNextTracksSection(trackId: number) {
      const nextSection = document.getElementById('next-tracks-section');
      const nextBody = document.getElementById('next-tracks-body');
      const nextToggleBtn = document.getElementById('next-tracks-toggle-btn') as HTMLButtonElement | null;
      const nextIndicator = document.getElementById('next-page-indicator');
      const nextFirstBtn = document.getElementById('next-first-btn') as HTMLButtonElement | null;
      const nextPrevBtn = document.getElementById('next-prev-btn') as HTMLButtonElement | null;
      const nextNextBtn = document.getElementById('next-next-btn') as HTMLButtonElement | null;
      if (!nextSection || !nextBody || !nextToggleBtn || !nextIndicator || !nextFirstBtn || !nextPrevBtn || !nextNextBtn) return;
      if (selectedDetailTrackId !== trackId) return;

      const nextPageSize = 10;
      const sourceTracks = filteredNextTracksFor(trackId);
      const safePageCount = Math.max(1, Math.ceil(sourceTracks.length / nextPageSize));
      const page = Math.min(safePageCount - 1, Math.max(0, nextTracksPageByTrackId[trackId] ?? 0));
      const collapsed = isDetailSectionCollapsed(trackId, 'next-tracks');
      nextTracksPageByTrackId[trackId] = page;
      const items = sourceTracks.slice(page * nextPageSize, (page + 1) * nextPageSize);

      nextSection.classList.toggle('collapsed', collapsed);
      nextBody.hidden = collapsed;
      nextToggleBtn.textContent = collapsed ? 'Expand' : 'Collapse';
      nextIndicator.textContent = `Page ${page + 1} / ${safePageCount}`;
      nextFirstBtn.disabled = page === 0;
      nextPrevBtn.disabled = page === 0;
      nextNextBtn.disabled = page >= safePageCount - 1;
      nextBody.innerHTML = `
        <div class="suggestions">
          ${items.map((item) => `
            <div class="suggestion" data-track-id="${item.id}">
              <strong><button type="button" class="nav-link inline" data-nav-kind="artist" data-nav-value="${esc(item.artist ?? 'Unknown Artist')}">${esc(item.artist ?? 'Unknown Artist')}</button> - ${esc(item.title ?? 'Untitled')}</strong><br>
              <small>${albumNameFor(item) ? `<button type="button" class="nav-link inline subtle" data-nav-kind="album" data-nav-value="${esc(albumNameFor(item))}" data-nav-artist="${esc(item.artist ?? '')}">${esc(albumNameFor(item))}</button> · ` : ''}<span data-raw-bpm="${item.effective_bpm ?? ''}" data-track-id="${item.id}">${displayBpm(item.effective_bpm, item.id as number)} BPM</span> · ${esc(item.effective_key ?? '--')} · ${formatBitrate(item.bitrate)} · ${esc(item.reason ?? '')}</small>
            </div>
          `).join('') || `<div class="empty">${esc(nextTracksEmptyMessage())}</div>`}
        </div>
      `;
      bindSuggestionCards(nextBody);
    }

    async function refreshSelectedTrackRecommendations(options: { resetPage?: boolean } = {}) {
      const { resetPage = false } = options;
      if (selectedDetailTrackId == null) return;
      const trackId = selectedDetailTrackId;
      if (!document.getElementById('next-tracks-body')) return;
      const requestToken = ++nextTracksRefreshToken;
      try {
        const response = await fetch(`/api/tracks/${trackId}?intent=${encodeURIComponent(nextTracksIntent)}`);
        if (!response.ok) throw new Error(`Could not refresh recommendations (${response.status})`);
        const refreshed = await response.json();
        if (requestToken !== nextTracksRefreshToken || selectedDetailTrackId !== trackId) return;
        nextTracksByTrackId[trackId] = Array.isArray(refreshed.next_tracks) ? refreshed.next_tracks as Record<string, unknown>[] : [];
        if (resetPage) nextTracksPageByTrackId[trackId] = 0;
        renderNextTracksSection(trackId);
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Could not refresh recommendations.', 'error');
      }
    }

    function updateRecentNewTrackIdsFromTracks(items: Record<string, unknown>[]) {
      if (!hasScanBaseline) return;
      recentNewTrackIds = new Set(
        items
          .map((track) => Number(track.id))
          .filter((id) => Number.isFinite(id) && !preScanTrackIds.has(id)),
      );
      persistRecentNewTrackIds();
      renderQuickFilters();
    }

    function updateDuplicateTrackIdsFromTracks(items: Record<string, unknown>[]) {
      const duplicateGroups = new Map<string, Record<string, unknown>[]>();
      const normalizedTrackTitle = (track: Record<string, unknown>) => normalizeText(String(track.title ?? ''));
      const normalizedTrackArtist = (track: Record<string, unknown>) => normalizeText(String(track.artist ?? ''));
      const normalizedTrackDuration = (track: Record<string, unknown>) => {
        const duration = Number(track.duration ?? 0);
        if (!Number.isFinite(duration) || duration <= 0) return '';
        return String(Math.round(duration / 2));
      };
      for (const track of items) {
        const key = String(track.spotify_id ?? '').trim()
          || String(track.file_hash ?? '').trim()
          || [
            normalizedTrackArtist(track),
            normalizedTrackTitle(track),
            normalizedTrackDuration(track),
          ].join('|');
        if (!key) continue;
        const bucket = duplicateGroups.get(key) ?? [];
        bucket.push(track);
        duplicateGroups.set(key, bucket);
      }
      const sourcePriority = (track: Record<string, unknown>) => {
        const path = String(track.path ?? '').trim().toLowerCase();
        if (!path) return 0;
        if (path.startsWith('gdrive:')) return 1;
        if (path.startsWith('dropbox:')) return 2;
        return 0;
      };
      duplicateTrackIds = new Set(
        [...duplicateGroups.values()]
          .filter((bucket) => bucket.length > 1)
          .flatMap((bucket) => bucket.map((track) => Number(track.id)).filter((id) => Number.isFinite(id))),
      );
      duplicateRepresentativeTrackIds = new Set(
        [...duplicateGroups.values()]
          .filter((bucket) => bucket.length > 1)
          .map((bucket) => [...bucket].sort((a, b) => {
            const sourceDelta = sourcePriority(a) - sourcePriority(b);
            if (sourceDelta !== 0) return sourceDelta;
            const titleDelta = normalizeText(String(a.title ?? '')).localeCompare(normalizeText(String(b.title ?? '')));
            if (titleDelta !== 0) return titleDelta;
            return Number(a.id) - Number(b.id);
          })[0])
          .map((track) => Number(track.id))
          .filter((id) => Number.isFinite(id)),
      );
    }

    function selectedTracks(): Record<string, unknown>[] {
      return tracks.filter((track) => selectedTrackIds.has(Number(track.id)));
    }

    function selectAllVisibleTracks() {
      const visibleIds = visibleTracksOrdered()
        .map((track) => Number(track.id))
        .filter((id) => Number.isFinite(id));
      for (const id of visibleIds) selectedTrackIds.add(id);
      renderList(tracks);
      renderBulkToolbar();
      showToast(visibleIds.length === 1 ? 'Selected 1 visible track.' : `Selected ${visibleIds.length} visible tracks.`, 'success');
    }

    function selectVisibleGoogleDriveTracksMissingBpm() {
      const visibleIds = visibleTracksOrdered()
        .filter((track) => isGoogleDriveTrackPath(String(track.path ?? '')) && !hasBpm(track))
        .map((track) => Number(track.id))
        .filter((id) => Number.isFinite(id));
      for (const id of visibleIds) selectedTrackIds.add(id);
      renderList(tracks);
      renderBulkToolbar();
      showToast(
        visibleIds.length
          ? (visibleIds.length === 1
            ? 'Selected 1 visible Google Drive track missing BPM.'
            : `Selected ${visibleIds.length} visible Google Drive tracks missing BPM.`)
          : 'No visible Google Drive tracks are missing BPM.',
        visibleIds.length ? 'success' : 'info',
      );
    }

    async function analyzeVisibleGoogleDriveTracksMissingBpm() {
      const visibleIds = visibleTracksOrdered()
        .filter((track) => isGoogleDriveTrackPath(String(track.path ?? '')) && !hasBpm(track))
        .map((track) => Number(track.id))
        .filter((id) => Number.isFinite(id));
      if (!visibleIds.length) {
        showToast('No visible Google Drive tracks are missing BPM.', 'info');
        return;
      }
      for (const id of visibleIds) selectedTrackIds.add(id);
      renderList(tracks);
      renderBulkToolbar();
      await reanalyzeBpmBulk(visibleIds, { label: 'visible Google Drive tracks missing BPM' });
    }

    function toggleTrackSelection(trackId: number) {
      if (selectedTrackIds.has(trackId)) selectedTrackIds.delete(trackId);
      else selectedTrackIds.add(trackId);
      renderList(tracks);
      renderBulkToolbar();
    }

    function setScanStatus(message: string, state: 'idle' | 'running' | 'success' | 'error' = 'idle') {
      scanStatusEl.textContent = message;
      scanStatusEl.dataset.state = state;
      updateDesktopStatusBadge();
      syncAddMusicUi();
    }

    function setScanProgressSource(label: string) {
      scanProgressSourceLabel = String(label ?? '').trim() || 'Local scan';
      if (scanProgressSourceEl) scanProgressSourceEl.textContent = scanProgressSourceLabel;
    }

    function scanCompletionMessage(summary: Record<string, unknown> | null): string {
      const scanned = Number(summary?.scanned ?? 0);
      const analyzed = Number(summary?.analyzed ?? 0);
      const skipped = Number(summary?.skipped ?? 0);
      const errors = Number(summary?.errors ?? 0);
      const parts = [
        `${scanned} scanned`,
        `${analyzed} analyzed`,
        skipped ? `${skipped} skipped` : '',
        errors ? `${errors} errors` : '',
      ].filter(Boolean);
      return `Scan finished: ${parts.join(', ')}.`;
    }

    function updateDesktopStatusBadge() {
      if (!desktopStatusBadge) return;
      if (activeScanStatus === 'queued' || activeScanStatus === 'running') {
        desktopStatusBadge.textContent = 'Background scan active';
        desktopStatusBadge.dataset.state = 'running';
        return;
      }
      if (activeScanStatus === 'completed') {
        desktopStatusBadge.textContent = 'Desktop collection ready';
        desktopStatusBadge.dataset.state = 'success';
        return;
      }
      if (activeScanStatus === 'failed') {
        desktopStatusBadge.textContent = 'Background scan failed';
        desktopStatusBadge.dataset.state = 'error';
        return;
      }
      if (activeScanStatus === 'cancelled') {
        desktopStatusBadge.textContent = 'Background scan stopped';
        desktopStatusBadge.dataset.state = 'idle';
        return;
      }
      desktopStatusBadge.textContent = '';
      desktopStatusBadge.dataset.state = 'idle';
    }

    function setScanProgress(current: number, total: number, file = 'No scan in progress') {
      const safeCurrent = Math.max(0, current);
      const safeTotal = Math.max(0, total);
      const percent = safeTotal > 0 ? Math.min(100, (safeCurrent / safeTotal) * 100) : 0;
      if (scanProgressMetaEl) scanProgressMetaEl.textContent = `${safeCurrent} / ${safeTotal}`;
      if (scanProgressBarEl) scanProgressBarEl.style.width = `${percent}%`;
      if (scanProgressFileEl) scanProgressFileEl.textContent = file;
    }

    function setArtworkAnalysisProgress(options: {
      state: ArtworkAnalysisState;
      current: number;
      total: number;
      succeeded?: number;
      failed?: number;
      detail?: string;
    }) {
      const current = Math.max(0, options.current);
      const total = Math.max(0, options.total);
      const succeeded = Math.max(0, options.succeeded ?? 0);
      const failed = Math.max(0, options.failed ?? 0);
      const percent = total > 0 ? Math.min(100, (current / total) * 100) : 0;
      artworkAnalysisState = options.state;
      artworkAnalysisCurrent = current;
      artworkAnalysisTotal = total;
      artworkAnalysisSucceeded = succeeded;
      artworkAnalysisFailed = failed;
      artworkAnalysisDetail = options.detail
        ?? (options.state === 'running'
          ? `Succeeded ${succeeded} · Failed ${failed}`
          : `Processed ${current} of ${total} · Succeeded ${succeeded} · Failed ${failed}`);
      const { progressEl, statusEl, metaEl, barEl, detailEl } = getArtworkAnalysisProgressElements();
      if (progressEl) {
        progressEl.hidden = options.state === 'idle';
        progressEl.dataset.state = options.state;
      }
      if (statusEl) {
        statusEl.textContent = options.state === 'running'
          ? 'Artwork analysis running'
          : options.state === 'success'
            ? 'Artwork analysis complete'
            : options.state === 'error'
              ? 'Artwork analysis finished with errors'
              : 'Artwork analysis idle';
      }
      if (metaEl) metaEl.textContent = `${current} / ${total}`;
      if (barEl) barEl.style.width = `${percent}%`;
      if (detailEl) detailEl.textContent = artworkAnalysisDetail;
    }

    function updateNowPlayingBar(audio?: HTMLAudioElement | null) {
      const track = nowPlayingTrackId == null
        ? activeTrack()
        : tracks.find((item) => Number(item.id) === nowPlayingTrackId) ?? activeTrack();
      if (!nowPlayingBarEl) return;
      if (!track) {
        nowPlayingBarEl.hidden = true;
        nowPlayingBarEl.dataset.state = 'idle';
        return;
      }
      const currentAudio = audio ?? document.getElementById('local-audio') as HTMLAudioElement | null;
      const isPlaying = Boolean(currentAudio && !currentAudio.paused);
      const stateLabel = currentAudio
        ? (currentAudio.ended ? 'Ended' : currentAudio.muted ? 'Muted' : isPlaying ? 'Playing' : 'Paused')
        : 'Ready';
      nowPlayingBarEl.hidden = false;
      nowPlayingBarEl.dataset.state = isPlaying ? 'playing' : 'paused';
      nowPlayingBarEl.setAttribute('aria-label', `Playback ${stateLabel.toLowerCase()}`);
      syncMuteButton(currentAudio);
    }

    function syncMuteButton(audio?: HTMLAudioElement | null) {
      if (!muteBtn) return;
      const currentAudio = audio ?? document.getElementById('local-audio') as HTMLAudioElement | null;
      const muted = Boolean(currentAudio?.muted ?? audioMuted);
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      muteBtn.title = muted ? 'Unmute' : 'Mute';
      muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
      const icon = muteBtn.querySelector('#mute-btn-icon') as HTMLElement | null;
      if (icon) icon.textContent = muted ? '🔇' : '🔊';
    }

    function playbackUrlForTrack(track: Record<string, unknown>, trackId: number) {
      const trackPath = String(track.path ?? '').trim();
      const isGoogleDriveTrack = isGoogleDriveTrackPath(trackPath);
      const isCloudTrack = isGoogleDriveTrack || trackPath.startsWith('dropbox:');
      return isCloudTrack
        ? `/api/tracks/${trackId}/stream`
        : (adapter.mediaUrlForPath?.(trackPath) || `/api/tracks/${trackId}/stream`);
    }

    function logPlaybackDebug(message: string, level: 'info' | 'warning' | 'error' | 'success' = 'info', context?: Record<string, unknown>) {
      appendScanLog(message, level, { category: 'playback', ...(context ?? {}) });
    }

    async function primeAndPlayTrack(trackId: number) {
      const track = tracks.find((item) => Number(item.id) === trackId) ?? null;
      if (!track) return false;
      const audio = document.getElementById('local-audio') as HTMLAudioElement | null;
      if (!audio) return false;
      const playbackUrl = playbackUrlForTrack(track, trackId);
      logPlaybackDebug(`Prime playback requested for track ${trackId}`, 'info', {
        trackId,
        title: String(track.title ?? ''),
        artist: String(track.artist ?? ''),
        path: String(track.path ?? ''),
        playbackUrl,
        readyState: Number(audio.readyState ?? 0),
        networkState: Number(audio.networkState ?? 0),
        currentSrc: String(audio.currentSrc ?? ''),
      });
      audio.dataset.trackId = String(trackId);
      audio.dataset.probeUrl = `/api/tracks/${trackId}/stream`;
      // Only (re)load when the source changes: reloading the element that is
      // already playing this track restarts it, which is heard as a skip.
      const absolutePlaybackUrl = (() => {
        try { return new URL(playbackUrl, window.location.href).href; } catch { return playbackUrl; }
      })();
      if (String(audio.src ?? '') !== absolutePlaybackUrl && String(audio.src ?? '') !== playbackUrl) {
        audio.src = playbackUrl;
        try {
          audio.load();
        } catch {
          // Best-effort only.
        }
      }
      updateNowPlayingBar(audio);
      try {
        await audio.play();
        logPlaybackDebug(`Prime playback started for track ${trackId}`, 'success', {
          trackId,
          src: String(audio.currentSrc ?? audio.src ?? ''),
          readyState: Number(audio.readyState ?? 0),
          networkState: Number(audio.networkState ?? 0),
        });
        return true;
      } catch {
        logPlaybackDebug(`Prime playback blocked for track ${trackId}`, 'warning', {
          trackId,
          src: String(audio.currentSrc ?? audio.src ?? ''),
          readyState: Number(audio.readyState ?? 0),
          networkState: Number(audio.networkState ?? 0),
        });
        return false;
      }
    }

    function toggleCurrentAudioMute() {
      const audio = document.getElementById('local-audio') as HTMLAudioElement | null;
      if (!audio && nowPlayingTrackId == null) return false;
      audioMuted = audio ? !audio.muted : !audioMuted;
      if (audio) {
        audio.muted = audioMuted;
        updateNowPlayingBar(audio);
      } else {
        syncMuteButton();
      }
      flashElementClass(muteBtn, 'is-toggling', 180);
      showToast(audioMuted ? 'Playback muted.' : 'Playback unmuted.', 'info');
      return true;
    }

    function updateRenderedTrackDetail(track: Record<string, unknown>) {
      if (selectedDetailTrackId == null || Number(track.id) !== selectedDetailTrackId) return;
      const heading = document.getElementById('detail-track-heading');
      if (heading) {
        heading.innerHTML = `<button type="button" class="nav-link hero-link" data-nav-kind="artist" data-nav-value="${esc(track.artist ?? 'Unknown Artist')}">${esc(track.artist ?? 'Unknown Artist')}</button> - ${esc(track.title ?? 'Untitled')}`;
        bindLibraryNavLinks(heading);
      }
      const metaArtist = document.getElementById('meta-artist') as HTMLInputElement | null;
      if (metaArtist && document.activeElement !== metaArtist) metaArtist.value = String(track.artist ?? '');
      const metaTitle = document.getElementById('meta-title') as HTMLInputElement | null;
      if (metaTitle && document.activeElement !== metaTitle) metaTitle.value = String(track.title ?? '');
      const metaAlbum = document.getElementById('meta-album') as HTMLInputElement | null;
      if (metaAlbum && document.activeElement !== metaAlbum) metaAlbum.value = String(track.album ?? '');
      const metaKey = document.getElementById('meta-key') as HTMLInputElement | null;
      if (metaKey && document.activeElement !== metaKey) metaKey.value = String(track.key ?? track.effective_key ?? '');
      const artUrl = String(track.album_art_url ?? '').trim();
      const artSource = String(track.album_art_source ?? (artUrl ? 'unknown' : 'none'));
      const artConfidence = Number(track.album_art_confidence ?? 0);
      const artReviewStatus = String(track.album_art_review_status ?? (artUrl ? 'approved' : 'missing'));
      const artReviewNotes = String(track.album_art_review_notes ?? '');
      const coverLabel = String(track.album ?? track.title ?? 'Unknown');
      const coverClass = artReviewStatus === 'approved' ? 'success' : artReviewStatus === 'missing' ? 'subtle' : 'warn';

      const heroArt = document.querySelector('.hero-art') as HTMLElement | null;
      if (heroArt) {
        heroArt.style.backgroundImage = artUrl ? `url("${artUrl.replace(/"/g, '\\"')}")` : '';
      }

      const heroCover = document.querySelector('.hero-cover') as HTMLElement | null;
      if (heroCover) {
        heroCover.classList.toggle('no-art', !artUrl);
        heroCover.innerHTML = artUrl
          ? `<img src="${esc(artUrl)}" alt="Album cover" />`
          : `<div class="cover-placeholder"><div class="icon">♪</div><div>No cover</div><small>${esc(coverLabel)}</small></div>`;
      }

      const albumArtChip = document.getElementById('detail-album-art-chip');
      if (albumArtChip) {
        albumArtChip.textContent = artUrl ? 'Album art' : 'No album art';
        albumArtChip.className = artUrl ? 'chip success' : 'chip subtle';
      }

      const setChip = (id: string, text: string, className: string) => {
        const chip = document.getElementById(id);
        if (!chip) return;
        chip.textContent = text;
        chip.className = className;
      };
      setChip('detail-cover-status-chip-top', `Cover ${artReviewStatus}`, `chip ${coverClass}`);
      setChip('detail-cover-source-chip-top', `Source ${artSource || 'none'}`, 'chip subtle');
      setChip('detail-cover-score-chip-top', `Score ${artConfidence.toFixed(1)}`, 'chip subtle');
      setChip('detail-cover-status-chip-overview', `Cover ${artReviewStatus}`, `chip ${coverClass}`);
      setChip('detail-cover-source-chip-overview', `Source ${artSource || 'none'}`, 'chip subtle');
      setChip('detail-cover-score-chip-overview', `Score ${artConfidence.toFixed(1)}`, 'chip subtle');
      const coverMatchSource = document.getElementById('detail-cover-match-source');
      if (coverMatchSource) coverMatchSource.textContent = artSource || 'none';
      const coverMatchConfidence = document.getElementById('detail-cover-match-confidence');
      if (coverMatchConfidence) coverMatchConfidence.textContent = artConfidence.toFixed(1);
      const coverMatchStatus = document.getElementById('detail-cover-match-status');
      if (coverMatchStatus) coverMatchStatus.textContent = artReviewStatus;
      const coverMatchEmbedded = document.getElementById('detail-cover-match-embedded');
      if (coverMatchEmbedded) coverMatchEmbedded.textContent = String(track.embedded_album_art ? 'yes' : 'no');
      const coverMatchNotes = document.getElementById('detail-cover-match-notes');
      if (coverMatchNotes) coverMatchNotes.textContent = artReviewNotes || '';
    }

    function seekCurrentAudio(deltaSeconds: number) {
      const audio = document.getElementById('local-audio') as HTMLAudioElement | null;
      if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return false;
      audio.currentTime = Math.min(audio.duration, Math.max(0, audio.currentTime + deltaSeconds));
      updateNowPlayingBar(audio);
      return true;
    }

    function shellEscapePath(rawPath: string): string {
      return `'${rawPath.replace(/'/g, `'\\''`)}'`;
    }

    function slugifyExternalLabel(value: unknown): string {
      return String(value ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/-{2,}/g, '-');
    }

    function tunebatUrlForTrack(track: Record<string, unknown>): string {
      const spotifyId = String(track.spotify_id ?? '').trim();
      if (spotifyId) {
        const titleSlug = slugifyExternalLabel(track.title ?? 'track');
        const artistSlug = slugifyExternalLabel(track.artist ?? 'artist');
        const slug = [titleSlug, artistSlug].filter(Boolean).join('-') || spotifyId;
        return `https://tunebat.com/Info/${slug}/${spotifyId}`;
      }
      const title = String(track.title ?? '').trim();
      const artist = String(track.artist ?? '').trim();
      const searchQuery = [artist, title].filter(Boolean).join(' ').trim();
      if (!searchQuery) return 'https://tunebat.com/';
      return `https://tunebat.com/Search?q=${encodeURIComponent(searchQuery)}`;
    }

    async function copyActiveTrackPath() {
      const track = activeTrack();
      const rawPath = String(track?.path ?? '').trim();
      if (!rawPath) return false;
      try {
        await writeTextToClipboard(shellEscapePath(rawPath));
        showToast('Song path copied.', 'success');
        return true;
      } catch {
        showToast('Could not copy song path.', 'error');
        return false;
      }
    }

    async function copyFrontendLogs() {
      const list = document.getElementById('frontend-log-list');
      if (!list) return false;
      const text = list.innerText.trim();
      if (!text) return false;
      try {
        await writeTextToClipboard(text);
        showToast('Frontend logs copied.', 'success');
        return true;
      } catch {
        showToast('Could not copy frontend logs.', 'error');
        return false;
      }
    }

    async function copyActivityLogs() {
      const list = document.getElementById('activity-log-list');
      if (!list) return false;
      const text = list.innerText.trim();
      if (!text) return false;
      try {
        await writeTextToClipboard(text);
        showToast('Backend logs copied.', 'success');
        return true;
      } catch {
        showToast('Could not copy backend logs.', 'error');
        return false;
      }
    }

    async function writeTextToClipboard(text: string) {
      const value = String(text ?? '');
      if (!value) return;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return;
      }
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      textarea.style.pointerEvents = 'none';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (!copied) throw new Error('Clipboard copy command failed.');
    }

    function readCollapsedState(key: string, fallback: boolean): boolean {
      try {
        const raw = localStorage.getItem(key);
        if (raw == null) return fallback;
        return raw === '1';
      } catch {
        return fallback;
      }
    }

    function writeCollapsedState(key: string, collapsed: boolean) {
      try {
        localStorage.setItem(key, collapsed ? '1' : '0');
      } catch {
        // ignore local storage failures
      }
    }

    function syncCollapsibleLogSection(options: {
      bodyId: string;
      controlId: string;
      storageKey: string;
      fallbackCollapsed?: boolean;
      expandedLabel?: string;
      collapsedLabel?: string;
    }) {
      const bodyEl = document.getElementById(options.bodyId) as HTMLElement | null;
      const controlEl = document.getElementById(options.controlId) as HTMLElement | null;
      if (!bodyEl || !controlEl) return;
      const collapsed = readCollapsedState(options.storageKey, options.fallbackCollapsed === true);
      bodyEl.dataset.collapsed = collapsed ? 'true' : 'false';
      controlEl.dataset.collapsed = collapsed ? 'true' : 'false';
      if (options.expandedLabel && options.collapsedLabel) {
        controlEl.textContent = collapsed ? options.collapsedLabel : options.expandedLabel;
      }
      controlEl.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }

    function renderFrontendLogEntries(listEl: HTMLElement, entries: Record<string, unknown>[]) {
      if (!entries.length) {
        listEl.innerHTML = '<div class="scan-log-entry info">No frontend logs recorded yet.</div>';
        return;
      }
      listEl.innerHTML = entries.map((entry) => {
        const level = ['warning', 'error', 'success'].includes(String(entry.level ?? '')) ? String(entry.level) : 'info';
        const timestamp = String(entry.timestamp ?? '');
        const timeLabel = timestamp ? new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--:--:--';
        const category = String(entry.category ?? '').trim();
        const categoryLabel = category ? `[${category}] ` : '';
        return `<div class="scan-log-entry ${esc(level)}"><time class="scan-log-timestamp" datetime="${esc(timestamp)}">${esc(timeLabel)}</time>${esc(`${categoryLabel}${String(entry.message ?? '')}`)}</div>`;
      }).join('');
    }

    function selectRelativeTrack(offset: -1 | 1) {
      if (offset === 1 && playbackQueue.length) {
        const nextQueued = playbackQueue.shift();
        if (nextQueued != null) {
          updateNowPlayingBar();
          void selectTrack(String(nextQueued), true);
          return;
        }
      }
      const ordered = visibleTracksOrdered();
      if (!ordered.length || activeTrackId == null) return;
      const currentIndex = ordered.findIndex((track) => Number(track.id) === activeTrackId);
      if (currentIndex === -1) return;
      const next = ordered[currentIndex + offset];
      if (!next) return;
      void selectTrack(String(next.id), preferences.autoplayOnSelect);
    }

    function stepSelectionInList(offset: -1 | 1) {
      const ordered = visibleTracksOrdered();
      if (!ordered.length) return;
      if (activeTrackId == null) {
        void selectTrack(String(ordered[0].id), true, true);
        return;
      }
      const currentIndex = ordered.findIndex((track) => Number(track.id) === activeTrackId);
      const nextIndex = currentIndex === -1 ? 0 : Math.max(0, Math.min(ordered.length - 1, currentIndex + offset));
      const next = ordered[nextIndex];
      if (!next) return;
      void selectTrack(String(next.id), true, true);
    }

    function stepSelectionInListPage(direction: -1 | 1) {
      const ordered = visibleTracksOrdered();
      if (!ordered.length) return;
      const pageSize = Math.max(4, Math.floor(listEl.clientHeight / Math.max(1, listRowHeight())) - 1);
      if (activeTrackId == null) {
        setKeyboardPane('list', { focus: true });
        void selectTrack(String(ordered[0].id), true, true);
        return;
      }
      const currentIndex = ordered.findIndex((track) => Number(track.id) === activeTrackId);
      const nextIndex = currentIndex === -1 ? 0 : Math.max(0, Math.min(ordered.length - 1, currentIndex + pageSize * direction));
      const next = ordered[nextIndex];
      if (!next) return;
      setKeyboardPane('list', { focus: true });
      void selectTrack(String(next.id), true, true);
      requestAnimationFrame(() => {
        if (listIsVirtualized) {
          const rowHeight = listRowHeight();
          const centeredTop = Math.max(0, Math.round((nextIndex * rowHeight) - ((listEl.clientHeight - rowHeight) / 2)));
          renderVisibleTrackWindow(ordered, centeredTop);
          listEl.scrollTop = centeredTop;
          requestAnimationFrame(() => {
            listEl.querySelector<HTMLElement>(`.row[data-id="${next.id}"]`)?.classList.add('active');
          });
          return;
        }
        listEl.querySelector<HTMLElement>(`.row[data-id="${next.id}"]`)?.scrollIntoView({ block: 'center' });
      });
    }

    function shouldShowActivityLogEntry(item: {
      message: string;
      eventType?: string;
    }) {
      if (activityLogFilter === 'all') return true;
      return item.eventType === 'bpm_missing' || item.message.includes('missing BPM (');
    }

    function renderActivityLogEntries() {
      const targetLogEl = document.getElementById('activity-log-list') as HTMLElement | null;
      if (!targetLogEl) return;
      const entries = pendingScanLogEntries.filter(shouldShowActivityLogEntry).slice(0, 80);
      if (!entries.length) {
        targetLogEl.innerHTML = `<div class="scan-log-entry info">${
          activityLogFilter === 'bpm-missing'
            ? 'No missing BPM logs yet.'
            : 'No scan activity.'
        }</div>`;
        return;
      }
      const fragment = document.createDocumentFragment();
      for (const item of entries) {
        const entry = document.createElement('div');
        entry.className = `scan-log-entry ${item.level}`;
        const timestamp = document.createElement('time');
        timestamp.className = 'scan-log-timestamp';
        timestamp.dateTime = item.timestamp;
        timestamp.textContent = item.timestampLabel;
        entry.appendChild(timestamp);
        entry.append(document.createTextNode(item.message));
        fragment.appendChild(entry);
      }
      targetLogEl.innerHTML = '';
      targetLogEl.appendChild(fragment);
      scanLogFlushTimer = null;
    }

    function flushPendingScanLogs() {
      if (!pendingScanLogEntries.length) {
        scanLogFlushTimer = null;
        renderActivityLogEntries();
        return;
      }
      pendingScanLogEntries = pendingScanLogEntries
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
        .slice(0, 120);
      renderActivityLogEntries();
    }

    function isServerCallLog(message: string) {
      return message.includes('dj-assist-server') || message.includes('server match ');
    }

    function renderServerCallSummary() {
      const listEl = document.getElementById('activity-server-list') as HTMLElement | null;
      if (!listEl) return;
      if (!recentServerCallEntries.length) {
        listEl.innerHTML = '<div class="scan-log-entry info">No server calls yet.</div>';
        return;
      }
      listEl.innerHTML = recentServerCallEntries.map((entry) => (
        `<div class="scan-history-item scan-server-call-item">`
          + `<strong>${esc(entry.trackLabel)}</strong>`
          + `<span>${esc(entry.detail)}</span>`
          + `<time class="scan-log-timestamp" datetime="${esc(entry.timestamp)}">${esc(entry.timestampLabel)}</time>`
        + `</div>`
      )).join('');
    }

    function updateServerCallSummary(
      message: string,
      level: 'info' | 'warning' | 'error' | 'success',
      timestamp: string,
      timestampLabel: string,
    ) {
      if (!isServerCallLog(message)) return;
      const separator = message.indexOf(': ');
      const trackLabel = separator === -1 ? 'Server activity' : message.slice(0, separator).trim();
      const detail = separator === -1 ? message.trim() : message.slice(separator + 2).trim();
      recentServerCallEntries.unshift({ message, level, timestamp, timestampLabel, trackLabel, detail });
      if (recentServerCallEntries.length > 12) recentServerCallEntries = recentServerCallEntries.slice(0, 12);
      renderServerCallSummary();
    }

    function persistClientDiagnosticLog(
      message: string,
      level: 'info' | 'warning' | 'error' | 'success',
      category = 'scan-log',
      context?: Record<string, unknown>,
    ) {
      const payload = JSON.stringify({
        message,
        level,
        category,
        context,
      });
      const useKeepalive = new TextEncoder().encode(payload).length <= 60_000;
      void (async () => {
        let lastError = '';
        let lastStatus: number | null = null;
        let lastBody = '';
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          try {
            const response = await fetch('/api/logs/client', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              keepalive: useKeepalive,
              body: payload,
            });
            if (response.ok) return;
            lastStatus = response.status;
            lastBody = (await response.text().catch(() => '')).slice(0, 400);
            lastError = `http ${response.status}`;
          } catch (error) {
            lastError = error instanceof Error ? error.message : String(error);
          }
          if (attempt < 3) {
            await new Promise((resolve) => window.setTimeout(resolve, attempt * 250));
          }
        }
        const warningKey = `${category}:${message}:${lastStatus ?? lastError}`.slice(0, 240);
        if (failedClientLogWarnings.has(warningKey)) return;
        failedClientLogWarnings.add(warningKey);
        if (failedClientLogWarnings.size > 40) failedClientLogWarnings.clear();
        console.warn('[frontend-log] failed to persist log entry', {
          message,
          level,
          category,
          error: lastError,
          status: lastStatus,
          responseBody: lastBody,
        });
      })();
    }

    function isExpectedWaveformUnavailable(error: unknown): boolean {
      if (!(error instanceof Error)) return false;
      return error.message.includes('waveform_unavailable') || error.message.includes('could not be decoded during scan') || error.message.includes('no decoded duration');
    }

    function appendScanLog(
      message: string,
      level: 'info' | 'warning' | 'error' | 'success' = 'info',
      context?: Record<string, unknown>,
      options?: { timestamp?: string; eventType?: string },
    ) {
      const rawTimestamp = String(options?.timestamp ?? '').trim();
      const now = rawTimestamp ? new Date(rawTimestamp) : new Date();
      const nowMs = Number.isFinite(now.getTime()) ? now.getTime() : Date.now();
      const signature = `${level}|${message}`;
      const lastSeenMs = recentScanLogSignatures.get(signature) ?? 0;
      if (nowMs - lastSeenMs < 5000) return;
      recentScanLogSignatures.set(signature, nowMs);
      if (recentScanLogSignatures.size > 500) {
        const entries = [...recentScanLogSignatures.entries()].sort((a, b) => b[1] - a[1]).slice(0, 300);
        recentScanLogSignatures.clear();
        for (const [key, value] of entries) recentScanLogSignatures.set(key, value);
      }
      pendingScanLogEntries.push({
        message,
        level,
        timestamp: now.toISOString(),
        timestampLabel: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        eventType: String(options?.eventType ?? ''),
      });
      updateServerCallSummary(
        message,
        level,
        now.toISOString(),
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      );
      persistClientDiagnosticLog(message, level, 'scan-log', context);
      if (scanLogFlushTimer) return;
      scanLogFlushTimer = setTimeout(() => {
        flushPendingScanLogs();
      }, 220);
    }

    function pickNestedObject(value: unknown, path: string[]): Record<string, unknown> | null {
      let current: unknown = value;
      for (const key of path) {
        if (!current || typeof current !== 'object') return null;
        current = (current as Record<string, unknown>)[key];
      }
      return current && typeof current === 'object' ? current as Record<string, unknown> : null;
    }

    function extractSpotifyDebugPayload(value: unknown): unknown {
      const candidates = [
        value,
        value && typeof value === 'object' ? (value as Record<string, unknown>).spotify_debug : undefined,
        pickNestedObject(value, ['stdout'])?.spotify_debug,
        pickNestedObject(value, ['stdout', 'debug'])?.spotify_debug,
        pickNestedObject(value, ['art_refresh'])?.spotify_debug,
        pickNestedObject(value, ['stdout', 'art_refresh'])?.spotify_debug,
        pickNestedObject(value, ['stdout', 'debug', 'art_refresh'])?.spotify_debug,
      ];
      return candidates.find((candidate) => {
        if (typeof candidate === 'string') return candidate.trim().length > 0;
        return Boolean(candidate);
      });
    }

    function spotifyDebugEventLevel(event: Record<string, unknown>): 'info' | 'warning' | 'error' {
      const stage = String(event.stage ?? '').toLowerCase();
      const status = Number(event.status ?? 0);
      const responseExcerpt = String(event.response_excerpt ?? '').toLowerCase();
      if (
        status >= 400 ||
        stage.includes('error') ||
        /error|exception|invalid_client|unauthorized|timed out|timeout/.test(responseExcerpt)
      ) {
        return 'error';
      }
      if (status === 429 || stage.includes('retry')) return 'warning';
      return 'info';
    }

    function formatStructuredLogValue(value: unknown): string {
      if (value == null) return '';
      if (typeof value === 'string') return value.trim();
      if (Array.isArray(value)) {
        return value
          .map((item) => formatStructuredLogValue(item))
          .filter(Boolean)
          .join('\n');
      }
      if (typeof value === 'object') {
        const record = value as Record<string, unknown>;
        if (typeof record.raw === 'string' && record.raw.trim()) return record.raw.trim();
        if (typeof record.category === 'string' && record.category.trim()) {
          const clone = { ...record };
          delete clone.category;
          const rest = Object.keys(clone).length ? ` ${JSON.stringify(clone)}` : '';
          return `[${record.category}]${rest}`;
        }
        try {
          return JSON.stringify(record);
        } catch {
          return String(record);
        }
      }
      return String(value).trim();
    }

    function appendSpotifyStderrLog(
      prefix: string,
      stderrRaw: unknown,
      baseContext?: Record<string, unknown>,
    ) {
      const stderr = formatStructuredLogValue(stderrRaw);
      if (!stderr) return;
      const lines = stderr.split('\n').map((line) => line.trim()).filter(Boolean);
      let appended = false;
      for (const line of lines) {
        if (!line.startsWith('[spotify-debug] ')) continue;
        const payload = line.slice('[spotify-debug] '.length).trim();
        if (!payload) continue;
        try {
          const parsed = JSON.parse(payload) as Record<string, unknown>;
          const stage = String(parsed.stage ?? '');
          if (!stage) continue;
          const status = parsed.status != null ? ` status=${String(parsed.status)}` : '';
          const meta = parsed.meta && typeof parsed.meta === 'object' ? parsed.meta as Record<string, unknown> : null;
          const kind = meta?.kind ? ` kind=${String(meta.kind)}` : '';
          const query = typeof meta?.query === 'string' && meta.query
            ? ` query="${meta.query}"`
            : '';
          const excerpt = typeof parsed.response_excerpt === 'string' && parsed.response_excerpt
            ? ` resp=${parsed.response_excerpt}`
            : '';
          appendScanLog(`${prefix} Spotify ${stage}:${kind}${status}${query}${excerpt}`, spotifyDebugEventLevel(parsed), {
            ...baseContext,
            category: 'spotify-debug',
            spotifyDebugEvent: parsed,
          });
          appended = true;
        } catch {
          appendScanLog(`${prefix} Spotify stderr: ${payload}`, 'warning', {
            ...baseContext,
            category: 'spotify-debug',
          });
          appended = true;
        }
      }
      if (!appended) {
        appendScanLog(`${prefix} stderr: ${stderr}`, 'warning', {
          ...baseContext,
          category: 'process-stderr',
        });
      }
    }

    function appendSpotifyDebugLog(
      prefix: string,
      spotifyDebugRaw: unknown,
      baseContext?: Record<string, unknown>,
    ) {
      const rawPayload = extractSpotifyDebugPayload(spotifyDebugRaw);
      if (!rawPayload) return;
      try {
        const parsed = typeof rawPayload === 'string'
          ? JSON.parse(rawPayload) as Record<string, unknown>
          : rawPayload as Record<string, unknown>;
        const events = Array.isArray(parsed.events) ? parsed.events as Record<string, unknown>[] : [];
        const querySummaries = Array.isArray(parsed.queries) ? parsed.queries as Record<string, unknown>[] : [];
        const errors = Array.isArray(parsed.errors) ? parsed.errors as Record<string, unknown>[] : [];
        for (const item of querySummaries) {
          const query = String(item.query ?? '').slice(0, 120);
          const items = Number(item.items ?? 0);
          if (!query) continue;
          appendScanLog(`${prefix} Spotify query "${query}" -> ${items} item(s)`, 'info', {
            ...baseContext,
            category: 'spotify-debug',
            spotifyDebug: parsed,
          });
        }
        for (const error of errors) {
          const query = String(error.query ?? '').slice(0, 120);
          const message = String(error.error ?? 'Unknown Spotify error');
          appendScanLog(
            `${prefix} Spotify query error${query ? ` "${query}"` : ''}: ${message}`,
            'error',
            {
              ...baseContext,
              category: 'spotify-debug',
              spotifyDebugError: error,
            },
          );
        }
        for (const event of events) {
          const stage = String(event.stage ?? '');
          if (!stage) continue;
          const status = event.status != null ? ` status=${String(event.status)}` : '';
          const meta = event.meta && typeof event.meta === 'object' ? event.meta as Record<string, unknown> : null;
          const kind = meta?.kind ? ` kind=${String(meta.kind)}` : '';
          const query = typeof meta?.query === 'string' && meta.query
            ? ` query="${meta.query}"`
            : '';
          const excerpt = typeof event.response_excerpt === 'string' && event.response_excerpt
            ? ` resp=${event.response_excerpt}`
            : '';
          appendScanLog(`${prefix} Spotify ${stage}:${kind}${status}${query}${excerpt}`, spotifyDebugEventLevel(event), {
            ...baseContext,
            category: 'spotify-debug',
            spotifyDebugEvent: event,
          });
        }
        if (!querySummaries.length && !events.length && !errors.length) {
          appendScanLog(`${prefix} Spotify debug: ${JSON.stringify(parsed).slice(0, 400)}`, 'info', {
            ...baseContext,
            category: 'spotify-debug',
          });
        }
      } catch {
        appendScanLog(`${prefix} Spotify debug: ${String(rawPayload).slice(0, 400)}`, 'info', {
          ...baseContext,
          category: 'spotify-debug',
        });
      }
    }

    function resetScanLog() {
      pendingScanLogEntries = [];
      recentServerCallEntries = [];
      recentScanLogSignatures.clear();
      if (scanLogFlushTimer) {
        clearTimeout(scanLogFlushTimer);
        scanLogFlushTimer = null;
      }
      renderServerCallSummary();
      const targetLogEl = document.getElementById('activity-log-list') as HTMLElement | null;
      if (targetLogEl) targetLogEl.innerHTML = '<div class="scan-log-entry info">No scan activity.</div>';
    }

    function syncActivityLogFilterUi() {
      const allBtn = document.getElementById('activity-log-filter-all') as HTMLButtonElement | null;
      const bpmBtn = document.getElementById('activity-log-filter-bpm-missing') as HTMLButtonElement | null;
      const allActive = activityLogFilter === 'all';
      allBtn?.setAttribute('aria-pressed', allActive ? 'true' : 'false');
      bpmBtn?.setAttribute('aria-pressed', allActive ? 'false' : 'true');
    }

    function setActivityLogFilter(filter: 'all' | 'bpm-missing') {
      activityLogFilter = filter;
      syncActivityLogFilterUi();
      renderActivityLogEntries();
    }

    function isScanRunning(): boolean {
      return activeScanStatus === 'queued' || activeScanStatus === 'running';
    }

    function currentRefreshIntervalMs(): number {
      return isScanRunning() ? 1000 : 20000;
    }

    async function refreshFromDb(options?: { includeLibrary?: boolean; includeHistory?: boolean; mode?: 'light' | 'full' }) {
      if (refreshInFlight) {
        refreshQueued = true;
        if ((options?.mode ?? 'full') === 'full') queuedRefreshMode = 'full';
        else if (!queuedRefreshMode) queuedRefreshMode = 'light';
        return;
      }
      refreshInFlight = true;
      lastDbRefreshAt = Date.now();
      try {
        await loadTracks(searchEl.value.trim());
        if ((options?.mode ?? 'full') === 'full') {
          if (options?.includeLibrary) await loadLibraryOverview();
          if (options?.includeHistory) await loadScanHistory();
        }
      } finally {
        refreshInFlight = false;
        if (refreshQueued) {
          refreshQueued = false;
          const nextMode = queuedRefreshMode ?? options?.mode ?? 'full';
          queuedRefreshMode = null;
          void refreshFromDb({ ...options, mode: nextMode });
        }
      }
    }

    function ensureBackgroundRefreshLoop() {
      if (backgroundRefreshTimer) {
        clearInterval(backgroundRefreshTimer);
        backgroundRefreshTimer = null;
      }
      backgroundRefreshTimer = setInterval(() => {
        if (document.hidden) return;
        void refreshFromDb({
          includeLibrary: false,
          includeHistory: false,
          mode: 'light',
        });
      }, currentRefreshIntervalMs());
    }

    function queueDbRefresh(delayMs = 4500, mode: 'light' | 'full' = 'light') {
      if (queuedDbRefreshTimer) clearTimeout(queuedDbRefreshTimer);
      queuedRefreshMode = mode === 'full' ? 'full' : queuedRefreshMode ?? 'light';
      const elapsedSinceRefresh = Date.now() - lastDbRefreshAt;
      const effectiveDelay = elapsedSinceRefresh >= 1500
        ? 0
        : Math.max(delayMs, 1500 - elapsedSinceRefresh);
      queuedDbRefreshTimer = setTimeout(() => {
        queuedDbRefreshTimer = null;
        void refreshFromDb({
          includeLibrary: mode === 'full',
          includeHistory: mode === 'full',
          mode,
        });
      }, effectiveDelay);
    }

    function pushRecentDirectory(directory: string) {
      void directory;
    }

    function setScanSummary(summary?: Record<string, unknown> | null, job?: Record<string, unknown> | null) {
      void summary;
      void job;
    }

    function scanInProgressEmptyTitle() {
      return 'Your collection is being scanned.';
    }

    function scanInProgressEmptyMessage() {
      return 'Your collection is being scanned and will appear shortly on the screen.';
    }

    function scanAwareDetailEmptyMarkup() {
      if (isLocalScanActive()) {
        return `
          <div class="empty empty-state">
            <strong>${esc(scanInProgressEmptyTitle())}</strong>
            <span>${esc(scanInProgressEmptyMessage())}</span>
          </div>
        `;
      }
      return '<div class="empty">Select a track from the library to view details.</div>';
    }

    function renderScanHistory() {
      if (currentPanel === 'library') renderLibraryPanel();
    }

    function clearActiveTrackDetail() {
      activeTrackId = null;
      nowPlayingTrackId = null;
      selectedDetailTrackId = null;
      detailEl.innerHTML = scanAwareDetailEmptyMarkup();
      updateNowPlayingBar();
    }

    function openEditMetadataModal() {
      if (!editMetadataModal) return;
      const track = activeTrack();
      if (!track) return;
      saveEditMetadataInFlight = false;
      if (saveEditMetadataBtn) {
        saveEditMetadataBtn.disabled = false;
        saveEditMetadataBtn.textContent = 'Save Metadata';
      }
      if (editMetadataStatusEl) {
        editMetadataStatusEl.textContent = 'Press Enter or Save Metadata to apply changes.';
        editMetadataStatusEl.dataset.state = 'idle';
      }
      (document.getElementById('edit-meta-artist') as HTMLInputElement | null)!.value = String(track.artist ?? '');
      (document.getElementById('edit-meta-title') as HTMLInputElement | null)!.value = String(track.title ?? '');
      (document.getElementById('edit-meta-album') as HTMLInputElement | null)!.value = String(track.album ?? '');
      (document.getElementById('edit-meta-key') as HTMLInputElement | null)!.value = String(track.key ?? track.effective_key ?? '');
      (document.getElementById('edit-meta-tags') as HTMLInputElement | null)!.value = Array.isArray(track.custom_tags) ? (track.custom_tags as string[]).join(', ') : '';
      const genreInput = document.getElementById('edit-meta-genre') as HTMLInputElement | null;
      if (genreInput) {
        genreInput.value = String(track.genre_override ?? '');
        genreInput.placeholder = String(track.genre ?? '').trim() ? `File tag: ${String(track.genre)}` : 'No genre tag';
        genreInput.dataset.original = genreInput.value;
      }
      (document.getElementById('edit-meta-notes') as HTMLTextAreaElement | null)!.value = String(track.track_notes ?? '');
      openModal(editMetadataModal);
      requestAnimationFrame(() => {
        const input = document.getElementById('edit-meta-artist') as HTMLInputElement | null;
        input?.focus();
        input?.select();
        showInputSuggestions(input);
      });
    }

    async function saveEditMetadataModal() {
      if (activeTrackId == null || saveEditMetadataInFlight) return;
      const savedTrackId = activeTrackId;
      saveEditMetadataInFlight = true;
      const activeElement = document.activeElement as HTMLElement | null;
      activeElement?.blur();
      if (saveEditMetadataBtn) {
        saveEditMetadataBtn.disabled = true;
        saveEditMetadataBtn.textContent = 'Saving…';
      }
      if (editMetadataStatusEl) {
        editMetadataStatusEl.textContent = 'Saving metadata into the file and library…';
        editMetadataStatusEl.dataset.state = 'saving';
      }
      const artistInput = document.getElementById('edit-meta-artist') as HTMLInputElement | null;
      const titleInput = document.getElementById('edit-meta-title') as HTMLInputElement | null;
      const albumInput = document.getElementById('edit-meta-album') as HTMLInputElement | null;
      const keyInput = document.getElementById('edit-meta-key') as HTMLInputElement | null;
      const tagsInput = document.getElementById('edit-meta-tags') as HTMLInputElement | null;
      const notesInput = document.getElementById('edit-meta-notes') as HTMLTextAreaElement | null;
      const genreInput = document.getElementById('edit-meta-genre') as HTMLInputElement | null;
      const genreChanged = Boolean(genreInput) && genreInput!.value.trim() !== String(genreInput!.dataset.original ?? '');
      try {
        const saved = await saveTrackMetadata(activeTrackId, {
          ...(genreChanged ? { genre_override: genreInput!.value.trim() } : {}),
          artist: artistInput?.value.trim() ?? '',
          title: titleInput?.value.trim() ?? '',
          album: albumInput?.value.trim() ?? '',
          key: keyInput?.value.trim() ?? '',
          custom_tags: (tagsInput?.value ?? '').split(',').map((tag) => tag.trim()).filter(Boolean),
          track_notes: notesInput?.value.trim() ?? '',
        }, { reloadDetail: false });
        if (!saved) {
          if (editMetadataStatusEl) {
            editMetadataStatusEl.textContent = 'Save failed. Check the file and try again.';
            editMetadataStatusEl.dataset.state = 'error';
          }
          if (saveEditMetadataBtn) {
            saveEditMetadataBtn.disabled = false;
            saveEditMetadataBtn.textContent = 'Save Metadata';
          }
          return;
        }
        if (editMetadataStatusEl) {
          editMetadataStatusEl.textContent = 'Saved.';
          editMetadataStatusEl.dataset.state = 'success';
        }
        editMetadataModal?.querySelectorAll<HTMLInputElement>('input').forEach((input) => input.blur());
        closeModal(editMetadataModal);
        openPanel('track');
        requestAnimationFrame(() => {
          preserveHighlightedTrack(savedTrackId, { ensureVisible: true, focusList: true });
        });
      } finally {
        saveEditMetadataInFlight = false;
      }
    }

    function openDeleteTracksModal(ids: number[], source: 'single' | 'bulk') {
      const uniqueIds = [...new Set(ids.filter((id) => Number.isFinite(id)))];
      if (!uniqueIds.length || !deleteTrackModal) return;
      pendingDeleteTrackIds = uniqueIds;
      pendingDeleteSource = source;
      if (deleteTrackRemoveFileEl) deleteTrackRemoveFileEl.checked = false;
      if (deleteTrackTitleEl) {
        deleteTrackTitleEl.textContent = uniqueIds.length === 1 ? 'Delete Track' : `Delete ${uniqueIds.length} Tracks`;
      }
      if (deleteTrackMessageEl) {
        if (uniqueIds.length === 1) {
          const track = tracks.find((item) => Number(item.id) === uniqueIds[0]) ?? null;
          const artist = String(track?.artist ?? '').trim();
          const title = String(track?.title ?? '').trim() || 'Untitled';
          const label = artist ? `${artist} - ${title}` : title;
          deleteTrackMessageEl.textContent = `Remove "${label}" from DJ Assist. You can also delete the audio file from the computer.`;
        } else {
          deleteTrackMessageEl.textContent = `Remove ${uniqueIds.length} tracks from DJ Assist. You can also delete their audio files from the computer.`;
        }
      }
      openModal(deleteTrackModal);
      requestAnimationFrame(() => {
        deleteTrackRemoveFileEl?.focus();
      });
    }

    function closeDeleteTracksModal() {
      pendingDeleteTrackIds = [];
      pendingDeleteSource = 'single';
      lastDeleteShortcutAt = 0;
      if (deleteTrackRemoveFileEl) deleteTrackRemoveFileEl.checked = false;
      closeModal(deleteTrackModal);
    }

    function openQuitAppModal() {
      if (!quitAppModal || quitAppInFlight) return;
      openModal(quitAppModal);
      requestAnimationFrame(() => {
        cancelQuitAppBtn?.focus();
      });
    }

    async function closeQuitAppModal() {
      closeModal(quitAppModal);
      await adapter.cancelQuit();
    }

    async function confirmQuitApp() {
      if (quitAppInFlight) return;
      quitAppInFlight = true;
      try {
        if (hasActiveScanOrImport()) {
          await cancelActiveScanOrImport();
          await waitForScanOrImportIdle();
        }
        await adapter.confirmQuit();
      } finally {
        quitAppInFlight = false;
      }
    }

    async function pruneMissingTracks(ids: number[]) {
      const uniqueIds = [...new Set(ids.filter((id) => Number.isFinite(id)))];
      if (!uniqueIds.length) return;

      const orderedBeforeDelete = visibleTracksOrdered();
      const activeDeleted = activeTrackId != null && uniqueIds.includes(activeTrackId);
      let nextTrackId: number | null = null;
      if (activeDeleted) {
        const activeIndex = orderedBeforeDelete.findIndex((track) => Number(track.id) === activeTrackId);
        if (activeIndex >= 0) {
          const nextCandidate = orderedBeforeDelete
            .slice(activeIndex + 1)
            .find((track) => !uniqueIds.includes(Number(track.id)));
          const prevCandidate = orderedBeforeDelete
            .slice(0, activeIndex)
            .reverse()
            .find((track) => !uniqueIds.includes(Number(track.id)));
          nextTrackId = Number(nextCandidate?.id ?? prevCandidate?.id ?? 0) || null;
        }
      }

      await fetch('/api/tracks/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: uniqueIds, action: 'delete' }),
      });

      for (const id of uniqueIds) selectedTrackIds.delete(id);
      await loadTracks(searchEl.value.trim());
      await loadLibraryOverview();
      await loadSets();
      if (currentPanel === 'sets') await renderSetsPanel();
      if (nextTrackId != null && tracks.some((track) => Number(track.id) === nextTrackId)) {
        await selectTrack(String(nextTrackId), true, true);
      } else if (activeTrackId != null && uniqueIds.includes(activeTrackId)) {
        clearActiveTrackDetail();
      }
      renderBulkToolbar();
      showToast(uniqueIds.length === 1 ? 'Missing file removed from the library.' : `${uniqueIds.length} missing files removed from the library.`, 'warning');
    }

    async function deleteTracksFromLibrary(ids: number[], source: 'single' | 'bulk', deleteFiles = false) {
      const uniqueIds = [...new Set(ids.filter((id) => Number.isFinite(id)))];
      if (!uniqueIds.length) return;
      const undoSnapshots = trackSnapshotsForIds(uniqueIds);

      const orderedBeforeDelete = visibleTracksOrdered();
      const activeDeleted = activeTrackId != null && uniqueIds.includes(activeTrackId);
      let nextTrackId: number | null = null;
      if (activeDeleted) {
        const activeIndex = orderedBeforeDelete.findIndex((track) => Number(track.id) === activeTrackId);
        if (activeIndex >= 0) {
          const nextCandidate = orderedBeforeDelete
            .slice(activeIndex + 1)
            .find((track) => !uniqueIds.includes(Number(track.id)));
          const prevCandidate = orderedBeforeDelete
            .slice(0, activeIndex)
            .reverse()
            .find((track) => !uniqueIds.includes(Number(track.id)));
          nextTrackId = Number(nextCandidate?.id ?? prevCandidate?.id ?? 0) || null;
        }
      }

      const res = await fetch('/api/tracks/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: uniqueIds, action: 'delete', deleteFiles }),
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        showToast('Delete failed.', 'error');
        warningBanner.style.display = 'block';
        warningBanner.innerHTML = `<strong>Delete failed:</strong> ${esc(body || 'Unable to remove tracks from the library.')}`;
        return;
      }

      for (const id of uniqueIds) selectedTrackIds.delete(id);
      await loadTracks(searchEl.value.trim());
      await loadLibraryOverview();
      await loadSets();
      if (currentPanel === 'sets') await renderSetsPanel();
      if (nextTrackId != null && tracks.some((track) => Number(track.id) === nextTrackId)) {
        await selectTrack(String(nextTrackId), true, true);
      } else if (activeTrackId != null && uniqueIds.includes(activeTrackId)) {
        clearActiveTrackDetail();
      }
      renderBulkToolbar();
      setUndoAction({
        kind: 'delete',
        label: uniqueIds.length === 1 ? 'Delete Track' : 'Delete Tracks',
        tracks: undoSnapshots,
        deleteFiles,
      });
      if (deleteFiles) {
        showToast(
          source === 'single' ? 'Track and file deleted.' : `${uniqueIds.length} tracks and files deleted.`,
          'success',
          { label: 'Undo', onClick: () => { void undoLastAction(); } },
          { autoHideMs: 8000, toastKey: 'undo-last-action' },
        );
      } else {
        showToast(
          source === 'single' ? 'Track removed from the library.' : `${uniqueIds.length} tracks removed from the library.`,
          'success',
          { label: 'Undo', onClick: () => { void undoLastAction(); } },
          { autoHideMs: 8000, toastKey: 'undo-last-action' },
        );
      }
    }

    async function confirmDeleteTracks() {
      const ids = [...pendingDeleteTrackIds];
      const source = pendingDeleteSource;
      const deleteFiles = Boolean(deleteTrackRemoveFileEl?.checked);
      closeDeleteTracksModal();
      await deleteTracksFromLibrary(ids, source, deleteFiles);
    }

    function renderBulkToolbar() {
      const selected = selectedTracks();
      if (!selected.length) {
        bulkToolbarEl.innerHTML = '';
        bulkToolbarEl.classList.add('hidden');
        return;
      }
      bulkToolbarEl.classList.remove('hidden');

      const setOptions = sets.map((set) => `<option value="${set.id}">${esc(set.name)}</option>`).join('');
      bulkToolbarEl.innerHTML = `
        <div class="bulk-toolbar-main">
          <strong>${selected.length} selected</strong>
          <button type="button" class="btn" id="bulk-select-all-visible-btn">Select All Visible</button>
          <button type="button" class="btn danger" id="bulk-delete-btn">Delete</button>
          ${sets.length ? `
            <select id="bulk-set-select">
              ${setOptions}
            </select>
            <button type="button" class="btn" id="bulk-add-set-btn">Add To Playlist</button>
          ` : ''}
          <button type="button" class="icon-btn" id="bulk-clear-selection-btn">Clear</button>
        </div>
      `;

      const runBulkAction = async (action: string, extra: Record<string, unknown> = {}) => {
        const snapshotAction = ['ignore', 'unignore'].includes(action);
        const undoSnapshots = snapshotAction ? trackSnapshotsForIds([...selectedTrackIds]) : [];
        const res = await fetch('/api/tracks/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [...selectedTrackIds], action, ...extra }),
        });
        const payload = await res.json().catch(() => ({})) as Record<string, unknown>;
        if (!res.ok) {
          showToast(String(payload.error ?? 'Bulk update failed.'), 'error');
          return;
        }
        await loadTracks(searchEl.value.trim());
        await loadLibraryOverview();
        if (action === 'add_to_set') {
          const updated = Number(payload.updated ?? 0);
          const skipped = Number(payload.skipped ?? 0);
          if (Boolean(payload.missingSet)) {
            showToast('Playlist no longer exists. Reloading playlists.', 'error');
            await loadSets();
            return;
          }
          if (updated > 0 && skipped > 0) {
            showToast(`Added ${updated} tracks to the playlist. Skipped ${skipped} stale selections.`, 'warning');
          } else if (updated > 0) {
            showToast(updated === 1 ? 'Added 1 track to the playlist.' : `Added ${updated} tracks to the playlist.`, 'success');
          } else if (skipped > 0) {
            showToast('Selected tracks are no longer in the library. Reloading the list.', 'warning');
            await loadTracks(searchEl.value.trim());
          }
          await loadSets();
          if (currentPanel === 'sets') await renderSetsPanel();
        } else if (snapshotAction) {
          setUndoAction({
            kind: 'bulk-edit',
            label: action === 'ignore' ? 'Ignore Tracks' : 'Unignore Tracks',
            tracks: undoSnapshots,
          });
          showToast(
            action === 'ignore'
              ? (selectedTrackIds.size === 1 ? 'Track ignored.' : `${selectedTrackIds.size} tracks ignored.`)
              : (selectedTrackIds.size === 1 ? 'Track unignored.' : `${selectedTrackIds.size} tracks unignored.`),
            'success',
            { label: 'Undo', onClick: () => { void undoLastAction(); } },
            { autoHideMs: 8000, toastKey: 'undo-last-action' },
          );
        }
      };

      document.getElementById('bulk-select-all-visible-btn')?.addEventListener('click', () => {
        selectAllVisibleTracks();
      });
      document.getElementById('bulk-delete-btn')?.addEventListener('click', () => { openDeleteTracksModal([...selectedTrackIds], 'bulk'); });
      document.getElementById('bulk-add-set-btn')?.addEventListener('click', () => {
        const select = document.getElementById('bulk-set-select') as HTMLSelectElement | null;
        if (!select?.value) return;
        void runBulkAction('add_to_set', { setId: parseInt(select.value, 10) });
      });
      document.getElementById('bulk-clear-selection-btn')?.addEventListener('click', () => {
        selectedTrackIds.clear();
        renderBulkToolbar();
        renderList(tracks);
      });
    }

    // ── BPM display helpers ───────────────────────────────────────────────────
    function getMult(trackId: number): number {
      return trackMultipliers[trackId] ?? 1;
    }

    function displayBpm(raw: unknown, trackId: number): string {
      if (!raw) return '--';
      const mult = getMult(trackId);
      return String(Math.round(Number(raw) * mult));
    }

    function cycleMult(trackId: number) {
      const c = getMult(trackId);
      trackMultipliers[trackId] = c === 1 ? 2 : c === 2 ? 0.5 : 1;
    }

    // Apply a new multiplier for a track without re-rendering the full detail
    function applyMultToDetail(trackId: number) {
      const mult = getMult(trackId);
      const bpmDisplay = document.getElementById(`bpm-display-${trackId}`);
      if (bpmDisplay) bpmDisplay.textContent = displayBpm(bpmDisplay.dataset.bpm, trackId);
      document.getElementById(`bpm-mult-${trackId}`)?.querySelectorAll('button[data-mult]').forEach((b) => {
        (b as HTMLButtonElement).classList.toggle('active', parseFloat((b as HTMLButtonElement).dataset.mult!) === mult);
      });
      detailEl.querySelectorAll('.suggestion [data-raw-bpm]').forEach((el) => {
        const tid = parseInt((el as HTMLElement).dataset.trackId ?? '0', 10);
        (el as HTMLElement).textContent = displayBpm((el as HTMLElement).dataset.rawBpm, tid) + ' BPM';
      });
    }

    async function saveTrackMetadata(
      trackId: number,
      patch: Record<string, unknown>,
      options: { reloadDetail?: boolean } = {},
    ) {
      const { reloadDetail = false } = options;
      const res = await fetch(`/api/tracks/${trackId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) return null;
      const payload = await res.json();
      const updatedTrack = payload.track as Record<string, unknown> | undefined;
      if (updatedTrack) {
        const trackIndex = tracks.findIndex((item) => Number(item.id) === trackId);
        if (trackIndex !== -1) tracks[trackIndex] = updatedTrack;
        else tracks = [updatedTrack, ...tracks];
        const albumGroupKey = String(updatedTrack.album_group_key ?? '').trim();
        const albumArtistCanonical = String(updatedTrack.artist_canonical ?? '').trim();
        const albumAlbumCanonical = String(updatedTrack.album_canonical ?? '').trim();
        const shouldSyncAlbumArt = [
          'album_art_url',
          'album_art_source',
          'album_art_confidence',
          'album_art_review_status',
          'album_art_review_notes',
        ].some((key) => Object.prototype.hasOwnProperty.call(patch, key));
        if (shouldSyncAlbumArt) {
          const syncedAlbumArtPatch = {
            album_art_url: updatedTrack.album_art_url,
            album_art_source: updatedTrack.album_art_source,
            album_art_confidence: updatedTrack.album_art_confidence,
            album_art_review_status: updatedTrack.album_art_review_status,
            album_art_review_notes: updatedTrack.album_art_review_notes,
          };
          tracks = tracks.map((item) => {
            const itemAlbumGroupKey = String(item.album_group_key ?? '').trim();
            const itemArtistCanonical = String(item.artist_canonical ?? '').trim();
            const itemAlbumCanonical = String(item.album_canonical ?? '').trim();
            const matchesAlbumGroup = Boolean(albumGroupKey) && itemAlbumGroupKey === albumGroupKey;
            const matchesAlbumCanonical = !albumGroupKey
              && Boolean(albumArtistCanonical)
              && Boolean(albumAlbumCanonical)
              && itemArtistCanonical === albumArtistCanonical
              && itemAlbumCanonical === albumAlbumCanonical;
            if (!matchesAlbumGroup && !matchesAlbumCanonical) return item;
            return {
              ...item,
              ...syncedAlbumArtPatch,
            };
          });
        }
        refreshMetadataSuggestionLists();
        renderList(tracks);
        if (activeTrackId === trackId) preserveHighlightedTrack(trackId, { ensureVisible: true });
        if (selectedDetailTrackId === trackId || activeTrackId === trackId) {
          updateRenderedTrackDetail(updatedTrack);
          updateNowPlayingBar(document.getElementById('local-audio') as HTMLAudioElement | null);
        }
        // Avoid rebuilding the active player after modal metadata edits. Replacing
        // the detail pane tears down the audio element and can cause audible pops.
        if (reloadDetail && (selectedDetailTrackId === trackId || activeTrackId === trackId)) {
          await loadTrackDetail(String(trackId), false);
        }
      }
      void loadLibraryOverview();
      return payload;
    }

    function cloneTrackSnapshot(track: Record<string, unknown>): Record<string, unknown> {
      return JSON.parse(JSON.stringify(track)) as Record<string, unknown>;
    }

    function trackSnapshotsForIds(ids: number[]): Record<string, unknown>[] {
      return ids
        .map((id) => tracks.find((track) => Number(track.id) === id) ?? null)
        .filter((track): track is Record<string, unknown> => Boolean(track))
        .map((track) => cloneTrackSnapshot(track));
    }

    function setUndoAction(action: NonNullable<typeof lastUndoAction>) {
      lastUndoAction = action;
    }

    async function undoLastAction() {
      const action = lastUndoAction;
      if (!action) {
        showToast('Nothing to undo.', 'info');
        return;
      }
      lastUndoAction = null;
      if (action.kind === 'delete') {
        const response = await fetch('/api/tracks/restore', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tracks: action.tracks }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
          showToast(String(payload.error ?? 'Could not undo delete.'), 'error');
          return;
        }
        await loadTracks(searchEl.value.trim());
        await loadLibraryOverview();
        if (selectedDetailTrackId != null) {
          await loadTrackDetail(String(selectedDetailTrackId), false);
        }
        showToast(action.deleteFiles ? 'Library entries restored. Deleted files still need to be recovered manually.' : 'Deleted tracks restored.', 'success');
        return;
      }

      const response = await fetch('/api/tracks/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tracks: action.tracks }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        showToast(String(payload.error ?? 'Could not undo track changes.'), 'error');
        return;
      }
      await loadTracks(searchEl.value.trim());
      await loadLibraryOverview();
      if (selectedDetailTrackId != null) {
        await loadTrackDetail(String(selectedDetailTrackId), false);
      }
      showToast('Previous track changes restored.', 'success');
    }

    async function reanalyzeArtForTrack(
      trackId: number,
      options: { force?: boolean; reloadDetail?: boolean; suppressPropagationToast?: boolean } = {},
    ) {
      const { force = false, reloadDetail = false, suppressPropagationToast = false } = options;
      appendScanLog(`Reanalyze Art started for track ${trackId}`, 'info', {
        category: 'reanalyze-art',
        trackId,
        force,
      });
      const response = await fetch(`/api/tracks/${trackId}/reanalyze-art`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      const debugInfo = payload.debug && typeof payload.debug === 'object' ? payload.debug as Record<string, unknown> : undefined;
      appendSpotifyDebugLog('Reanalyze Art', debugInfo, { trackId, category: 'reanalyze-art' });
      appendSpotifyStderrLog('Reanalyze Art', debugInfo?.stderr, { trackId, category: 'reanalyze-art' });
      if (!response.ok) {
        appendScanLog(`Reanalyze Art failed for track ${trackId}: ${String(payload.error ?? 'Artwork refresh failed.')}`, 'error', {
          category: 'reanalyze-art',
          trackId,
          debug: debugInfo,
        });
        throw new Error(String(payload.error ?? 'Artwork refresh failed.'));
      }

      const refreshed = payload.track && typeof payload.track === 'object'
        ? payload.track as Record<string, unknown>
        : null;
      const propagated = Number(payload.propagated ?? 0);
      const albumGroupKey = String(refreshed?.album_group_key ?? '').trim();
      if (refreshed && albumGroupKey) {
        const artUrl = String(refreshed.album_art_url ?? '').trim();
        const artConfidence = Number(refreshed.album_art_confidence ?? 0) || null;
        const artReviewStatus = String(refreshed.album_art_review_status ?? '').trim() || 'approved';
        const artReviewNotes = String(refreshed.album_art_review_notes ?? '').trim();
        const artSource = String(refreshed.album_art_source ?? '').trim() || 'album_propagated';
        tracks = tracks.map((item) => {
          if (String(item.album_group_key ?? '').trim() !== albumGroupKey) return item;
          const isSourceTrack = Number(item.id) === trackId;
          return {
            ...item,
            album_art_url: artUrl,
            album_art_source: isSourceTrack ? artSource : 'album_propagated',
            album_art_confidence: artConfidence,
            album_art_review_status: artReviewStatus,
            album_art_review_notes: isSourceTrack
              ? artReviewNotes
              : 'propagated from reanalysis of same album',
          };
        });
      } else if (refreshed) {
        const trackIndex = tracks.findIndex((item) => Number(item.id) === trackId);
        if (trackIndex !== -1) tracks[trackIndex] = { ...tracks[trackIndex], ...refreshed };
        else tracks = [refreshed, ...tracks];
      }
      if (refreshed || propagated > 0) renderList(tracks);
      if (refreshed && (selectedDetailTrackId === trackId || activeTrackId === trackId)) {
        updateRenderedTrackDetail(refreshed);
      }
      if (reloadDetail) {
        await loadTrackDetail(String(trackId), false);
      }
      if (propagated > 0 && !suppressPropagationToast) {
        showToast(`Album art applied to ${propagated} other track${propagated === 1 ? '' : 's'} from the same album.`, 'success');
      }
      appendScanLog(`Reanalyze Art finished for track ${trackId}: ${String(payload.message ?? 'Artwork refresh complete.')}${propagated > 0 ? ` (propagated to ${propagated} album sibling${propagated === 1 ? '' : 's'})` : ''}`, 'success', {
        category: 'reanalyze-art',
        trackId,
        albumArtSource: String(refreshed?.album_art_source ?? ''),
        albumArtUrl: String(refreshed?.album_art_url ?? ''),
        propagated,
        debug: debugInfo,
      });
      return { payload, refreshed };
    }

    async function reanalyzeArtBulk(ids: number[], options: { force?: boolean; label?: string } = {}) {
      const { force = false, label = 'tracks' } = options;
      if (!ids.length) {
        showToast('No tracks to refresh art for.', 'info');
        return;
      }
      if (isDebugFlavor) {
        appendScanLog('Debug: bulk artwork analysis runs with bounded parallel workers.', 'info', {
          category: 'reanalyze-art-bulk',
          trackIds: ids,
        });
      }
      appendScanLog(`Fill Missing Art started for ${ids.length} ${label}.`, 'info', {
        category: 'reanalyze-art-bulk',
        trackIds: ids,
        force,
      });
      setArtworkAnalysisProgress({
        state: 'running',
        current: 0,
        total: ids.length,
        succeeded: 0,
        failed: 0,
        detail: `Starting artwork analysis for ${ids.length} ${label}.`,
      });
      showProgressToast('artwork-analysis-progress', `Artwork analysis 0/${ids.length} · starting ${label}`, 'info', false);
      const results: Array<Record<string, unknown>> = [];
      let succeeded = 0;
      let failed = 0;
      for (let index = 0; index < ids.length; index += 1) {
        const trackId = ids[index];
        try {
          const result = await reanalyzeArtForTrack(trackId, {
            force,
            reloadDetail: false,
            suppressPropagationToast: true,
          });
          const payload = result.payload && typeof result.payload === 'object'
            ? result.payload as Record<string, unknown>
            : {};
          results.push({
            id: trackId,
            ok: true,
            message: String(payload.message ?? 'Artwork refresh complete.'),
            debug: payload.debug,
          });
          succeeded += 1;
        } catch (error) {
          results.push({
            id: trackId,
            ok: false,
            message: error instanceof Error ? error.message : 'Artwork refresh failed.',
          });
          failed += 1;
        }
        const processed = index + 1;
        setArtworkAnalysisProgress({
          state: 'running',
          current: processed,
          total: ids.length,
          succeeded,
          failed,
          detail: `Processed ${processed} of ${ids.length} · Succeeded ${succeeded} · Failed ${failed}`,
        });
        showProgressToast(
          'artwork-analysis-progress',
          `Artwork analysis ${processed}/${ids.length} · ${succeeded} ok · ${failed} failed`,
          failed ? 'warning' : 'info',
          false,
        );
      }
      for (const item of results) {
        appendScanLog(`Art refresh track ${item.id}: ${String(item.message ?? '')}`, item.ok ? 'info' : 'error', {
          category: 'reanalyze-art-bulk',
          trackId: Number(item.id ?? 0),
          debug: item.debug && typeof item.debug === 'object' ? item.debug as Record<string, unknown> : undefined,
        });
      }
      await loadTracks(searchEl.value.trim());
      await loadLibraryOverview();
      if (selectedDetailTrackId != null) {
        await loadTrackDetail(String(selectedDetailTrackId), false);
      }
      setArtworkAnalysisProgress({
        state: failed > 0 ? 'error' : 'success',
        current: ids.length,
        total: ids.length,
        succeeded,
        failed,
        detail: `Finished ${label} · Succeeded ${succeeded} · Failed ${failed}`,
      });
      showProgressToast(
        'artwork-analysis-progress',
        `Artwork analysis finished ${ids.length}/${ids.length} · ${succeeded} ok · ${failed} failed`,
        failed ? 'warning' : 'success',
        true,
      );
      showToast(`Fill Missing Art finished: ${succeeded} succeeded, ${failed} failed.`, failed ? 'warning' : 'success');
    }

    function setAnalyzeAllArtworkButtonBusy(busy: boolean, count = 0) {
      const buttons = [
        document.getElementById('analyze-all-artwork-btn') as HTMLButtonElement | null,
        document.getElementById('quick-analyze-all-artwork-btn') as HTMLButtonElement | null,
      ].filter((button): button is HTMLButtonElement => Boolean(button));
      for (const button of buttons) {
        if (busy) {
          button.disabled = true;
          button.dataset.originalLabel ||= button.textContent?.trim() || 'Analyze All Artwork';
          button.textContent = count > 0 ? `Analyzing… (${count})` : 'Analyzing…';
          button.title = 'Artwork analysis is running.';
        } else {
          button.disabled = false;
          if (button.dataset.originalLabel) {
            button.textContent = button.dataset.originalLabel;
            delete button.dataset.originalLabel;
          }
          button.title = '';
        }
      }
    }

    function analyzeAllArtworkFromLoadedTracks() {
      const ids = tracks
        .map((track) => Number(track.id))
        .filter((id) => Number.isFinite(id));
      if (!ids.length) {
        showToast('No loaded tracks available for artwork analysis.', 'info');
        return;
      }
      setAnalyzeAllArtworkButtonBusy(true, ids.length);
      setArtworkAnalysisProgress({
        state: 'running',
        current: 0,
        total: ids.length,
        succeeded: 0,
        failed: 0,
        detail: `Starting artwork analysis for ${ids.length} loaded track${ids.length === 1 ? '' : 's'}.`,
      });
      showProgressToast('artwork-analysis-progress', `Artwork analysis starting for ${ids.length} loaded track${ids.length === 1 ? '' : 's'}.`, 'info', false);
      showToast(`Analyze All Artwork started for ${ids.length} loaded track${ids.length === 1 ? '' : 's'}.`, 'info');
      void reanalyzeArtBulk(ids, { force: true, label: 'all loaded tracks' })
        .finally(() => {
          setAnalyzeAllArtworkButtonBusy(false);
        });
    }

    function triggerMissingArtworkAfterScan(jobId: string) {
      if (autoArtworkScanJobIds.has(jobId)) return;
      autoArtworkScanJobIds.add(jobId);
      if (artworkAnalysisState === 'running') {
        appendScanLog('Skipping automatic missing artwork scan because artwork analysis is already running.', 'warning', {
          category: 'reanalyze-art-bulk',
          jobId,
        });
        return;
      }
      const ids = tracks
        .filter((track) => !String(track.album_art_url ?? '').trim())
        .map((track) => Number(track.id))
        .filter((id) => Number.isFinite(id));
      if (!ids.length) {
        appendScanLog('Automatic missing artwork scan skipped: no loaded tracks are missing art.', 'info', {
          category: 'reanalyze-art-bulk',
          jobId,
        });
        return;
      }
      appendScanLog(`Automatic missing artwork scan queued for ${ids.length} track${ids.length === 1 ? '' : 's'} after file scan completion.`, 'info', {
        category: 'reanalyze-art-bulk',
        jobId,
        trackIds: ids,
      });
      showToast(`Checking artwork for ${ids.length} track${ids.length === 1 ? '' : 's'} missing art.`, 'info');
      void reanalyzeArtBulk(ids, { label: 'tracks missing art after scan' }).catch((error) => {
        const message = error instanceof Error ? error.message : String(error);
        appendScanLog(`Automatic missing artwork scan failed: ${message}`, 'error', {
          category: 'reanalyze-art-bulk',
          jobId,
        });
        showToast('Automatic artwork scan failed.', 'error');
      });
    }

    async function reanalyzeBpmBulk(ids: number[], options: { label?: string } = {}) {
      const { label = 'tracks' } = options;
      if (!ids.length) {
        showToast('No tracks to analyze BPM for.', 'info');
        return;
      }
      if (isDebugFlavor) {
        appendScanLog('Debug: bulk BPM analysis runs with bounded parallel workers.', 'info', {
          category: 'reanalyze-bpm-bulk',
          trackIds: ids,
        });
      }
      appendScanLog(`Bulk BPM analysis started for ${ids.length} ${label}.`, 'info', {
        category: 'reanalyze-bpm-bulk',
        trackIds: ids,
      });
      const response = await fetch('/api/tracks/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, action: 'reanalyze_bpm' }),
      });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) {
        appendScanLog(`Bulk BPM analysis failed: ${String(payload.error ?? 'Bulk BPM analysis failed.')}`, 'error', {
          category: 'reanalyze-bpm-bulk',
          debug: payload,
        });
        showToast(String(payload.error ?? 'Bulk BPM analysis failed.'), 'error');
        return;
      }
      const results = Array.isArray(payload.results) ? payload.results as Record<string, unknown>[] : [];
      for (const item of results) {
        const debug = item.debug && typeof item.debug === 'object' ? item.debug as Record<string, unknown> : undefined;
        const googleDriveDownload = debug?.googleDriveDownload && typeof debug.googleDriveDownload === 'object'
          ? debug.googleDriveDownload as Record<string, unknown>
          : undefined;
        if (googleDriveDownload) {
          appendScanLog(
            `Track ${item.id}: Google Drive cache ${googleDriveDownload.cached ? 'reused' : 'downloaded'} for ${String(googleDriveDownload.name ?? 'file')}.`,
            'info',
            { category: 'reanalyze-bpm-bulk', trackId: Number(item.id ?? 0), googleDriveDownload },
          );
        }
        appendScanLog(
          `BPM analysis track ${item.id}: ${String(item.message ?? '')}`,
          item.ok ? 'success' : 'error',
          {
            category: 'reanalyze-bpm-bulk',
            trackId: Number(item.id ?? 0),
            debug,
          },
        );
      }
      await loadTracks(searchEl.value.trim());
      await loadLibraryOverview();
      if (selectedDetailTrackId != null) {
        await loadTrackDetail(String(selectedDetailTrackId), false);
      }
      const succeeded = Number(payload.succeeded ?? 0);
      const failed = Number(payload.failed ?? 0);
      showToast(`Analyze BPM finished: ${succeeded} succeeded, ${failed} failed.`, failed ? 'warning' : 'success');
    }

    async function readFileAsDataUrl(file: File): Promise<string> {
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result;
          if (typeof result === 'string' && result.startsWith('data:image/')) {
            resolve(result);
            return;
          }
          reject(new Error('Selected file is not a supported image.'));
        };
        reader.onerror = () => reject(reader.error ?? new Error('Could not read image file.'));
        reader.readAsDataURL(file);
      });
    }

    async function saveManualCoverArt(trackId: number, dataUrl: string, source: 'manual_upload' | 'manual_paste') {
      appendScanLog(`Manual cover art save started for track ${trackId}`, 'info', {
        category: 'manual-cover-art',
        trackId,
        source,
        size: dataUrl.length,
      });
      const payload = await saveTrackMetadata(
        trackId,
        {
          album_art_url: dataUrl,
          album_art_source: source,
          album_art_confidence: 100,
          album_art_review_status: 'approved',
          album_art_review_notes: source === 'manual_paste' ? 'manual image pasted from clipboard' : 'manual image uploaded from file',
        },
        { reloadDetail: false },
      );
      if (!payload?.track) {
        appendScanLog(`Manual cover art save failed for track ${trackId}`, 'error', {
          category: 'manual-cover-art',
          trackId,
          source,
        });
        throw new Error('Could not save cover art.');
      }
      appendScanLog(`Manual cover art saved for track ${trackId}`, 'success', {
        category: 'manual-cover-art',
        trackId,
        source,
      });
      return payload.track as Record<string, unknown>;
    }

    async function drawWaveform(
      trackId: number,
      src: string,
      cues: Array<{ time: number; label?: string }>,
      audio: HTMLAudioElement | null,
    ) {
      const canvas = document.getElementById(`waveform-${trackId}`) as HTMLCanvasElement | null;
      if (!canvas) return;
      const context = canvas.getContext('2d');
      if (!context) return;

      const width = canvas.clientWidth || 640;
      const height = canvas.clientHeight || 120;
      canvas.width = width;
      canvas.height = height;
      context.clearRect(0, 0, width, height);
      context.fillStyle = canvasFg(0.04);
      context.fillRect(0, 0, width, height);
      context.strokeStyle = 'rgba(255,108,0,0.9)';
      context.lineWidth = 1;

      const renderFallbackWaveform = (currentTime = audio?.currentTime ?? 0) => {
        context.clearRect(0, 0, width, height);
        context.fillStyle = canvasFg(0.04);
        context.fillRect(0, 0, width, height);
        const seed = (trackId % 17) + 7;
        const barCount = Math.max(48, Math.floor(width / 6));
        const progressRatio = audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.max(0, Math.min(1, currentTime / audio.duration))
          : 0;
        const progressX = progressRatio * width;
        for (let i = 0; i < barCount; i += 1) {
          const ratio = i / Math.max(1, barCount - 1);
          const x = ratio * width;
          const amplitude = 0.18 + (((Math.sin((i + seed) * 0.63) + 1) / 2) * 0.52);
          const barHeight = Math.max(10, amplitude * height * 0.9);
          const y = (height - barHeight) / 2;
          context.fillStyle = x <= progressX ? 'rgba(255,108,0,0.85)' : canvasFg(0.16);
          context.fillRect(x, y, Math.max(2, width / barCount - 1), barHeight);
        }
        context.strokeStyle = canvasFg(0.92);
        context.lineWidth = 2;
        context.beginPath();
        context.moveTo(progressX, 0);
        context.lineTo(progressX, height);
        context.stroke();
      };

      const bindFallbackScrubbing = () => {
        if (!audio) return;
        const seekFromPointer = (clientX: number) => {
          if (!Number.isFinite(audio.duration) || audio.duration <= 0) return;
          const rect = canvas.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
          audio.currentTime = ratio * audio.duration;
          renderFallbackWaveform(audio.currentTime);
        };
        let scrubbing = false;
        const stopScrub = () => { scrubbing = false; };
        canvas.addEventListener('pointerdown', (event) => {
          scrubbing = true;
          canvas.setPointerCapture(event.pointerId);
          seekFromPointer(event.clientX);
        });
        canvas.addEventListener('pointermove', (event) => {
          if (!scrubbing) return;
          seekFromPointer(event.clientX);
        });
        canvas.addEventListener('pointerup', stopScrub);
        canvas.addEventListener('pointercancel', stopScrub);
        canvas.addEventListener('click', (event) => {
          if (scrubbing) return;
          seekFromPointer(event.clientX);
        });
        const syncFallback = () => renderFallbackWaveform(audio.currentTime);
        audio.addEventListener('timeupdate', syncFallback);
        audio.addEventListener('seeked', syncFallback);
        audio.addEventListener('loadedmetadata', syncFallback);
        audio.addEventListener('canplay', syncFallback);
        audio.addEventListener('play', syncFallback);
        audio.addEventListener('pause', syncFallback);
      };

      if (!src.trim()) {
        renderFallbackWaveform();
        return;
      }

      try {
        const waveformRes = await fetch(`/api/tracks/${trackId}/waveform?width=${width}`);
        if (!waveformRes.ok) {
          let message = `waveform peaks failed (${waveformRes.status})`;
          try {
            const payload = await waveformRes.json();
            if (payload && typeof payload.error === 'string' && payload.error.trim()) {
              message = payload.error;
            }
            if (payload && typeof payload.code === 'string' && payload.code.trim()) {
              message = `${payload.code}: ${message}`;
            }
          } catch {
            // Ignore malformed error payloads and use the generic message.
          }
          throw new Error(message);
        }
        const waveformPayload = await waveformRes.json() as {
          waveform?: {
            duration?: number;
            peaks?: Array<{ min: number; max: number }>;
          };
        };
        const peaks = Array.isArray(waveformPayload.waveform?.peaks) ? waveformPayload.waveform!.peaks : [];
        const waveformDuration = Number(waveformPayload.waveform?.duration ?? audio?.duration ?? 0);
        if (!peaks.length) throw new Error('waveform peaks missing');
        if (!Number.isFinite(waveformDuration) || waveformDuration <= 0) {
          throw new Error('waveform duration missing');
        }
        const amp = height / 2;

        let rafId = 0;
        const renderFrame = (currentTime = audio?.currentTime ?? 0) => {
          context.clearRect(0, 0, width, height);
          context.fillStyle = canvasFg(0.04);
          context.fillRect(0, 0, width, height);
          const progressRatio = waveformDuration > 0 ? Math.max(0, Math.min(1, currentTime / waveformDuration)) : 0;
          const progressX = progressRatio * width;

          context.strokeStyle = canvasFg(0.18);
          context.lineWidth = 1;
          context.beginPath();
          peaks.forEach((peak, index) => {
            context.moveTo(index + 0.5, (1 + peak.min) * amp);
            context.lineTo(index + 0.5, Math.max(1, (1 + peak.max) * amp));
          });
          context.stroke();

          context.save();
          context.beginPath();
          context.rect(0, 0, progressX, height);
          context.clip();
          context.strokeStyle = 'rgba(255,108,0,0.95)';
          context.lineWidth = 1.2;
          context.beginPath();
          peaks.forEach((peak, index) => {
            context.moveTo(index + 0.5, (1 + peak.min) * amp);
            context.lineTo(index + 0.5, Math.max(1, (1 + peak.max) * amp));
          });
          context.stroke();
          context.restore();

          context.strokeStyle = 'rgba(255,212,138,0.95)';
          context.lineWidth = 1;
          for (const cue of cues) {
            const x = waveformDuration > 0 ? (cue.time / waveformDuration) * width : 0;
            context.beginPath();
            context.moveTo(x, 0);
            context.lineTo(x, height);
            context.stroke();
          }

          context.strokeStyle = canvasFg(0.95);
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(progressX, 0);
          context.lineTo(progressX, height);
          context.stroke();
        };

        const seekFromPointer = (clientX: number) => {
          if (!audio || !Number.isFinite(waveformDuration) || waveformDuration <= 0) return;
          const rect = canvas.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
          audio.currentTime = ratio * waveformDuration;
          renderFrame(audio.currentTime);
        };

        renderFrame();

        if (audio) {
          let scrubbing = false;
          const stopScrub = () => { scrubbing = false; };
          const syncWaveform = () => {
            if (document.visibilityState !== 'visible') return;
            renderFrame(audio.currentTime);
          };
          const tick = () => {
            if (document.visibilityState !== 'visible') {
              rafId = 0;
              return;
            }
            renderFrame(audio.currentTime);
            if (!audio.paused && !audio.ended) rafId = requestAnimationFrame(tick);
          };
          const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
              renderFrame(audio.currentTime);
              if (!audio.paused && !audio.ended && !rafId) {
                rafId = requestAnimationFrame(tick);
              }
              return;
            }
            if (rafId) cancelAnimationFrame(rafId);
            rafId = 0;
          };

          canvas.addEventListener('pointerdown', (event) => {
            scrubbing = true;
            canvas.setPointerCapture(event.pointerId);
            seekFromPointer(event.clientX);
          });
          canvas.addEventListener('pointermove', (event) => {
            if (!scrubbing) return;
            seekFromPointer(event.clientX);
          });
          canvas.addEventListener('pointerup', stopScrub);
          canvas.addEventListener('pointercancel', stopScrub);
          canvas.addEventListener('click', (event) => {
            if (scrubbing) return;
            seekFromPointer(event.clientX);
          });

          audio.addEventListener('timeupdate', syncWaveform);
          audio.addEventListener('seeked', syncWaveform);
          audio.addEventListener('loadedmetadata', syncWaveform);
          audio.addEventListener('pause', () => {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = 0;
            syncWaveform();
          });
          audio.addEventListener('play', () => {
            if (rafId) cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(tick);
          });
          document.addEventListener('visibilitychange', handleVisibilityChange);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (isExpectedWaveformUnavailable(error)) {
          renderFallbackWaveform();
          bindFallbackScrubbing();
          return;
        }
        appendScanLog(`Waveform preview fallback for track ${trackId}: ${message}`, 'warning', {
          category: 'waveform',
          trackId,
          source: src,
          audioCurrentTime: audio ? Number(audio.currentTime ?? 0) : null,
          audioDuration: audio ? Number(audio.duration ?? 0) : null,
          audioPaused: audio ? Boolean(audio.paused) : null,
          readyState: audio ? Number(audio.readyState ?? 0) : null,
          networkState: audio ? Number(audio.networkState ?? 0) : null,
          errorName: error instanceof Error ? error.name : typeof error,
          stack: error instanceof Error ? error.stack ?? null : null,
          userAgent: navigator.userAgent,
          visibilityState: document.visibilityState,
        });
        showToast('Waveform preview fell back to simplified mode.', 'warning');
        renderFallbackWaveform();
        bindFallbackScrubbing();
      }
    }

    // ── Panel switching ───────────────────────────────────────────────────────
    document.querySelectorAll('.panel-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const requestedPanel = ((btn as HTMLElement).dataset.panel ?? 'track') as 'track' | 'sets' | 'library' | 'activity';
        const panel = !isDebugFlavor && requestedPanel === 'activity' ? 'track' : requestedPanel;
        currentPanel = panel;
        document.querySelectorAll('.panel-tab').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        panelTrack.style.display = panel === 'track' ? '' : 'none';
        panelSets.style.display = panel === 'sets' ? '' : 'none';
        panelLibrary.style.display = panel === 'library' ? '' : 'none';
        if (panelActivity) panelActivity.style.display = panel === 'activity' ? '' : 'none';
        if (panel === 'sets') renderSetsPanel();
        if (panel === 'library') renderLibraryPanel();
        if (panel === 'activity' && isDebugFlavor) renderActivityPanel();
      });
    });

    // ── Sorting ───────────────────────────────────────────────────────────────
    function compareTracks(a: Record<string, unknown>, b: Record<string, unknown>): number {
      if (sortMode === 'name') {
        return String(a.title ?? '').localeCompare(String(b.title ?? '')) ||
          String(a.artist ?? '').localeCompare(String(b.artist ?? ''));
      }
      if (sortMode === 'artist-asc' || sortMode === 'artist-desc') {
        const av = String(a.artist ?? ''), bv = String(b.artist ?? '');
        if (av !== bv) return sortMode === 'artist-asc' ? av.localeCompare(bv) : bv.localeCompare(av);
        return String(a.title ?? '').localeCompare(String(b.title ?? ''));
      }
      if (sortMode === 'bpm-asc' || sortMode === 'bpm-desc') {
        const av = Number(a.effective_bpm ?? 0) * getMult(a.id as number);
        const bv = Number(b.effective_bpm ?? 0) * getMult(b.id as number);
        if (av !== bv) return sortMode === 'bpm-asc' ? av - bv : bv - av;
        return String(a.artist ?? '').localeCompare(String(b.artist ?? ''));
      }
      if (sortMode === 'key-asc' || sortMode === 'key-desc') {
        const ak = String(a.effective_key ?? ''), bk = String(b.effective_key ?? '');
        if (ak !== bk) return sortMode === 'key-asc' ? ak.localeCompare(bk) : bk.localeCompare(ak);
        const av = Number(a.effective_bpm ?? 0), bv = Number(b.effective_bpm ?? 0);
        if (av !== bv) return av - bv;
        return String(a.artist ?? '').localeCompare(String(b.artist ?? ''));
      }
      if (sortMode === 'duration-asc' || sortMode === 'duration-desc') {
        const av = Number(a.duration ?? 0), bv = Number(b.duration ?? 0);
        if (av !== bv) return sortMode === 'duration-asc' ? av - bv : bv - av;
        return String(a.artist ?? '').localeCompare(String(b.artist ?? ''));
      }
      if (sortMode === 'album-asc' || sortMode === 'album-desc') {
        const av = albumNameFor(a), bv = albumNameFor(b);
        if (av !== bv) return sortMode === 'album-asc' ? av.localeCompare(bv) : bv.localeCompare(av);
        const ac = String(a.artist ?? ''), bc = String(b.artist ?? '');
        if (ac !== bc) return ac.localeCompare(bc);
        return String(a.title ?? '').localeCompare(String(b.title ?? ''));
      }
      return String(a.artist ?? '').localeCompare(String(b.artist ?? ''));
    }

    const sortToggleLabels: Record<string, [string, string]> = {
      'sort-artist': ['Artist ▲', 'Artist ▼'],
      'sort-bpm':    ['BPM ▲',    'BPM ▼'],
      'sort-key':    ['Key ▲',    'Key ▼'],
      'sort-dur':    ['Dur ▲',    'Dur ▼'],
      'sort-album':  ['Album ▲',  'Album ▼'],
    };

    function setActiveSortButton(mode: string) {
      sortsEl.querySelectorAll('button[data-sort]').forEach((item) => {
        const btn = item as HTMLButtonElement;
        const sort = btn.dataset.sort ?? '';
        const isToggle = sort.endsWith('-asc');
        const base = sort.replace(/-asc$/, '');
        const isActive = isToggle
          ? (mode === `${base}-asc` || mode === `${base}-desc`)
          : sort === mode;
        btn.classList.toggle('active', isActive);
      });
    }
    setActiveSortButton(sortMode);

    // ── Track list ────────────────────────────────────────────────────────────
    function hasBpm(track: Record<string, unknown>): boolean {
      return Number(track.effective_bpm ?? 0) > 0;
    }

    function buildTrackRowSignature(track: Record<string, unknown>): string {
      return JSON.stringify({
        id: track.id,
        artist: track.artist ?? '',
        title: track.title ?? '',
        album: albumNameFor(track),
        path: track.path ?? '',
        sourceSummary: trackSourceSummary(track),
        sourceCount: Number(track.source_count ?? 0),
        bitrate: track.bitrate ?? '',
        bpm: track.effective_bpm ?? '',
        key: track.effective_key ?? '',
        duration: track.duration ?? '',
        tags: Array.isArray(track.custom_tags) ? (track.custom_tags as string[]).join('|') : '',
        genre: `${track.genre ?? ''}|${track.genre_override ?? ''}|${track.genre_lookup ?? ''}|${isGenreLookupPending(track)}|${genreColorsSignature}`,
        art: track.album_art_url ?? '',
        active: Number(track.id) === activeTrackId,
        selected: selectedTrackIds.has(Number(track.id)),
        recent: recentNewTrackIds.has(Number(track.id)),
        mult: getMult(track.id as number),
        prefs: [
          preferences.listShowAlbum,
          preferences.listShowBitrate,
          preferences.listShowTags,
          preferences.listShowBpmSource,
          preferences.listShowKey,
          preferences.listShowLength,
          preferences.listShowRecent,
          preferences.listShowSourcePath,
          preferences.genreDisplay,
        ].join('|'),
      });
    }

    function trackRowMarkup(track: Record<string, unknown>): string {
      return `
        <label class="row-check">
          <input type="checkbox" class="track-select" data-track-id="${track.id}" ${selectedTrackIds.has(Number(track.id)) ? 'checked' : ''} />
        </label>
        ${track.album_art_url ? `<img class="thumb" src="${esc(track.album_art_url)}" alt="" data-track-id="${track.id}" data-art-url="${esc(track.album_art_url)}" />` : '<div class="thumb placeholder">♪</div>'}
        <div>
          <strong><button type="button" class="nav-link inline" data-nav-kind="artist" data-nav-value="${esc(track.artist ?? 'Unknown Artist')}">${esc(track.artist ?? 'Unknown Artist')}</button> - ${esc(track.title ?? 'Untitled')}</strong>
          <span>${trackSubtitleParts(track).join(' · ')}</span>
        </div>
        ${rowMetricTemplate(track)}
        <div class="row-actions" role="group" aria-label="Quick actions">
          <button type="button" class="row-action" data-action="play" title="Play" aria-label="Play">▶</button>
          <button type="button" class="row-action" data-action="preview" title="Preview the drop (15s)" aria-label="Preview the drop">◔</button>
          <button type="button" class="row-action" data-action="add" title="Add to playlist" aria-label="Add to playlist">＋</button>
          <button type="button" class="row-action" data-action="more" title="More… (or right-click)" aria-label="More actions">⋯</button>
        </div>
      `;
    }

    // ── Row effects: key/tempo dot and waveform ribbon ───────────────────────
    function applyRowEffects() {
      document.body.dataset.rowFx = preferences.rowEffects ? 'on' : 'off';
    }

    function compatibilityFor(track: Record<string, unknown>, reference: Record<string, unknown>) {
      const keyScore = keyCompatibility(reference.effective_key, track.effective_key);
      const bpmScore = bpmCompatibility(reference.effective_bpm, track.effective_bpm);
      if (keyScore == null && bpmScore == null) return null;
      const level = keyScore === 2 && (bpmScore ?? 0) >= 1 ? 'good' : (keyScore ?? 0) >= 1 || (bpmScore ?? 0) >= 1 ? 'ok' : 'none';
      const keyText = keyScore == null ? 'key unknown' : keyScore === 2 ? 'key mixes smoothly' : keyScore === 1 ? 'key is workable' : 'key clashes';
      const bpmText = bpmScore == null ? 'tempo unknown' : bpmScore === 2 ? 'tempo almost identical' : bpmScore === 1 ? 'tempo within 6%' : 'tempo differs by more than 6%';
      return { level, reason: `Against the selected song: ${keyText} (${String(reference.effective_key ?? '?')} → ${String(track.effective_key ?? '?')}), ${bpmText}` };
    }

    function applyCompatDot(row: HTMLElement) {
      const dot = row.querySelector<HTMLElement>('.compat-dot');
      if (!dot) return;
      const reference = activeTrack();
      const track = trackById(Number(row.dataset.id));
      const result = reference && track && Number(track.id) !== activeTrackId ? compatibilityFor(track, reference) : null;
      if (result) {
        dot.dataset.level = result.level;
        dot.title = result.reason;
      } else {
        delete dot.dataset.level;
        dot.removeAttribute('title');
      }
    }

    type RowWavePeaks = { duration: number; peaks: Array<{ min: number; max: number }> };
    const rowWaveCache = new Map<number, RowWavePeaks | 'loading' | 'failed'>();
    let rowWaveRaf = 0;
    let rowWaveLastRatio = -1;

    function localAudioElement() {
      return document.getElementById('local-audio') as HTMLAudioElement | null;
    }

    function drawRowWave(canvas: HTMLCanvasElement, data: RowWavePeaks, ratio: number) {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      const step = width / data.peaks.length;
      const mid = height / 2;
      data.peaks.forEach((peak, index) => {
        const amplitude = Math.max(1.5, Math.max(Math.abs(peak.min), Math.abs(peak.max)) * mid);
        ctx.fillStyle = index / data.peaks.length < ratio ? 'rgba(255,108,0,0.95)' : 'rgba(255,255,255,0.24)';
        ctx.fillRect(index * step, mid - amplitude, Math.max(1, step * 0.62), amplitude * 2);
      });
      if (ratio > 0 && ratio < 1) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(Math.round(ratio * width) - 1, 0, 2, height);
      }
    }

    function tickRowWave() {
      rowWaveRaf = 0;
      if (!preferences.rowEffects || !preferences.rowWaveform || activeTrackId == null) return;
      const canvas = listEl.querySelector<HTMLCanvasElement>('.row.active .row-wave');
      const data = rowWaveCache.get(activeTrackId);
      if (!canvas || !data || typeof data === 'string') return;
      const audio = localAudioElement();
      const matches = audio && String(audio.dataset.trackId ?? '') === String(activeTrackId) && audio.duration > 0;
      const ratio = matches ? Math.max(0, Math.min(1, audio!.currentTime / audio!.duration)) : 0;
      if (Math.abs(ratio - rowWaveLastRatio) > 0.0005 || canvas.dataset.drawn !== String(activeTrackId)) {
        drawRowWave(canvas, data, ratio);
        rowWaveLastRatio = ratio;
        canvas.dataset.drawn = String(activeTrackId);
      }
      if (matches && !audio!.paused) rowWaveRaf = requestAnimationFrame(tickRowWave);
    }

    function scheduleRowWave() {
      if (!rowWaveRaf) rowWaveRaf = requestAnimationFrame(tickRowWave);
    }

    function ensureRowWave(row: HTMLElement) {
      if (!preferences.rowEffects || !preferences.rowWaveform || !row.classList.contains('active')) {
        row.querySelector('.row-wave')?.remove();
        return;
      }
      const trackId = Number(row.dataset.id);
      if (!Number.isFinite(trackId)) return;
      if (!row.querySelector('.row-wave')) {
        const canvas = document.createElement('canvas');
        canvas.className = 'row-wave entering';
        // Grow in once: a CSS animation on the base class would replay whenever the row is re-inserted.
        canvas.addEventListener('animationend', (event) => {
          event.stopPropagation();
          canvas.classList.remove('entering');
        }, { once: true });
        canvas.width = 480;
        canvas.height = 28;
        canvas.title = 'Click to seek';
        row.appendChild(canvas);
      }
      const cached = rowWaveCache.get(trackId);
      if (cached === undefined) {
        rowWaveCache.set(trackId, 'loading');
        void fetch(`/api/tracks/${trackId}/waveform?width=160`)
          .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
          .then((payload: { waveform?: { duration?: number; peaks?: Array<{ min: number; max: number }> } }) => {
            const peaks = payload.waveform?.peaks;
            const duration = Number(payload.waveform?.duration ?? 0);
            if (!Array.isArray(peaks) || !peaks.length) throw new Error('no peaks');
            rowWaveCache.set(trackId, { duration, peaks });
            rowWaveLastRatio = -1;
            scheduleRowWave();
          })
          .catch(() => rowWaveCache.set(trackId, 'failed'));
      } else {
        rowWaveLastRatio = -1;
        scheduleRowWave();
      }
    }

    function bindTrackRowEvents(row: HTMLElement) {
      if (row.dataset.bound !== 'true') {
        row.addEventListener('click', () => selectTrack(row.dataset.id!, preferences.autoplayOnSelect));
        row.addEventListener('dragstart', (e) => {
          (e as DragEvent).dataTransfer?.setData('text/track-id', String(row.dataset.id ?? ''));
          row.classList.add('dragging');
        });
        row.addEventListener('dragend', () => row.classList.remove('dragging'));
        row.dataset.bound = 'true';
      }
      const checkbox = row.querySelector('.track-select[data-track-id]') as HTMLInputElement | null;
      checkbox?.addEventListener('click', (event) => {
        event.stopPropagation();
      });
      checkbox?.addEventListener('change', () => {
        const trackId = parseInt(checkbox.dataset.trackId!, 10);
        if (checkbox.checked) selectedTrackIds.add(trackId);
        else selectedTrackIds.delete(trackId);
        renderBulkToolbar();
      });
      const thumb = row.querySelector('.thumb[data-track-id][data-art-url]') as HTMLImageElement | null;
      if (thumb && thumb.dataset.boundError !== 'true') {
        thumb.addEventListener('error', () => {
          const failedUrl = String(thumb.dataset.artUrl ?? '').trim();
          const trackId = Number.parseInt(String(thumb.dataset.trackId ?? '0'), 10);
          const currentTrack = tracks.find((item) => Number(item.id) === trackId);
          appendScanLog(
            `Album art failed to load for track ${trackId}: ${String(currentTrack?.artist ?? 'Unknown Artist')} - ${String(currentTrack?.title ?? 'Untitled')}`,
            'warning',
            {
              category: 'album-art',
              trackId,
              albumArtUrl: failedUrl,
              albumArtSource: String(currentTrack?.album_art_source ?? ''),
            },
          );
          const placeholder = document.createElement('div');
          placeholder.className = 'thumb placeholder';
          placeholder.textContent = '♪';
          thumb.replaceWith(placeholder);
        }, { once: true });
        thumb.dataset.boundError = 'true';
      }
      const bpmCell = row.querySelector('.bpm-cell[data-track-id]') as HTMLElement | null;
      bpmCell?.addEventListener('click', (e) => {
        e.stopPropagation();
        const tid = parseInt(bpmCell.dataset.trackId!, 10);
        cycleMult(tid);
        renderList(tracks);
        if (activeTrackId === tid) {
          applyMultToDetail(tid);
        } else {
          detailEl.querySelectorAll(`[data-raw-bpm][data-track-id="${tid}"]`).forEach((el) => {
            (el as HTMLElement).textContent = displayBpm((el as HTMLElement).dataset.rawBpm, tid) + ' BPM';
          });
        }
      });
      bindLibraryNavLinks(row);
    }

    function updateTrackRowElement(row: HTMLElement, track: Record<string, unknown>) {
      const signature = buildTrackRowSignature(track);
      row.dataset.id = String(track.id);
      const becameActive = Number(track.id) === activeTrackId && !row.classList.contains('active') && row.dataset.signature !== undefined;
      row.classList.toggle('active', Number(track.id) === activeTrackId);
      if (becameActive) {
        // Subtle arrival when the active song changes (CSS handles reduced motion).
        row.classList.remove('arrive');
        void row.offsetWidth;
        row.classList.add('arrive');
        row.addEventListener('animationend', () => row.classList.remove('arrive'), { once: true });
      }
      row.classList.toggle('flash', Number(track.id) === selectionFlashTrackId);
      row.classList.toggle('previewing', currentPreviewTrackId() === Number(track.id));
      applyGenreRowStyle(row, track, preferences.genreDisplay);
      if (row.dataset.signature === signature) return;
      row.dataset.signature = signature;
      // Carry the drawn ribbon over, so a metadata refresh does not blank it.
      const wave = row.querySelector('.row-wave');
      row.innerHTML = trackRowMarkup(track);
      if (wave) row.appendChild(wave);
      bindTrackRowEvents(row);
    }

    function createTrackRowElement(track: Record<string, unknown>): HTMLElement {
      const row = document.createElement('div');
      row.className = `row ${Number(track.id) === activeTrackId ? 'active' : ''} ${Number(track.id) === selectionFlashTrackId ? 'flash' : ''}`;
      row.draggable = true;
      updateTrackRowElement(row, track);
      return row;
    }

    function listRowHeight(): number {
      return document.body.dataset.listDensity === 'compact' ? 50 : 62;
    }

    function shouldVirtualizeList(count: number): boolean {
      return count > 250;
    }

    function renderTrackRows(rowsSource: Record<string, unknown>[], topOffset = 0, bottomOffset = 0) {
      const existingRows = new Map(
        Array.from(listEl.querySelectorAll<HTMLElement>('.row[data-id]')).map((row) => [row.dataset.id ?? '', row]),
      );
      const children: HTMLElement[] = [];
      if (topOffset > 0) {
        const spacer = document.createElement('div');
        spacer.className = 'list-spacer';
        spacer.style.height = `${topOffset}px`;
        children.push(spacer);
      }
      for (const [index, track] of rowsSource.entries()) {
        const key = String(track.id);
        const row = existingRows.get(key) ?? createTrackRowElement(track);
        updateTrackRowElement(row, track);
        applySeamNeighbours(row, rowsSource[index - 1], rowsSource[index + 1], preferences.genreDisplay);
        applyCompatDot(row);
        ensureRowWave(row);
        existingRows.delete(key);
        children.push(row);
      }
      if (bottomOffset > 0) {
        const spacer = document.createElement('div');
        spacer.className = 'list-spacer';
        spacer.style.height = `${bottomOffset}px`;
        children.push(spacer);
      }
      // Patch in place: replaceChildren() would detach and re-insert unchanged rows on every scan refresh.
      const keep = new Set<Node>(children);
      for (const node of Array.from(listEl.childNodes)) {
        if (!keep.has(node)) node.remove();
      }
      children.forEach((child, index) => {
        if (listEl.childNodes[index] !== child) listEl.insertBefore(child, listEl.childNodes[index] ?? null);
      });
    }

    function renderVisibleTrackWindow(sorted: Record<string, unknown>[], scrollTop: number) {
      const rowHeight = listRowHeight();
      const viewportHeight = Math.max(listEl.clientHeight, rowHeight * 8);
      const overscan = 10;
      const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
      const end = Math.min(
        sorted.length,
        Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan,
      );
      renderTrackRows(
        sorted.slice(start, end),
        start * rowHeight,
        Math.max(0, (sorted.length - end) * rowHeight),
      );
    }

    function renderList(items: Record<string, unknown>[]) {
      const sorted = visibleTracks(items);
      currentRenderedList = sorted;
      const previousScrollTop = listEl.scrollTop;
      if (hiddenCountBadge) hiddenCountBadge.textContent = `Shown: ${sorted.length}`;
      if (statusbar) {
        const duplicateLabel = hideDuplicateCopiesEl?.checked && duplicateTrackIds.size
          ? ` | Duplicates: <strong>${duplicateTrackIds.size}</strong> · Hidden copies filtered`
          : duplicateTrackIds.size
            ? ` | Duplicates: <strong>${duplicateTrackIds.size}</strong>`
            : '';
        statusbar.innerHTML = `Settings: <strong>${tracks.length}</strong> | Visible: <strong>${sorted.length}</strong>${activeQuickFilter ? ` | Filter: <strong>${esc(activeQuickFilterLabel())}</strong>` : ''}${recentNewTrackIds.size ? ` | New: <strong>${recentNewTrackIds.size}</strong>` : ''}${duplicateLabel}${activeArtistScope ? ` | Artist: <strong>${esc(activeArtistScope)}</strong>` : ''}${activeAlbumScope ? ` | Album: <strong>${esc(activeAlbumScope)}</strong>` : ''} | <button type="button" class="statusbar-action" id="statusbar-select-all-visible-btn">Select All Visible</button>`;
      }
      if (!items.length) {
        listIsVirtualized = false;
        listEl.innerHTML = `
          <div class="empty empty-state">
            <strong>${esc(isLocalScanActive() ? scanInProgressEmptyTitle() : 'Your collection is empty.')}</strong>
            <span>${esc(isLocalScanActive() ? scanInProgressEmptyMessage() : 'Choose a music source and import tracks into the desktop app.')}</span>
            <div class="empty-actions">
              <button type="button" class="btn" id="list-empty-choose-folder-btn">Add Music</button>
              <button type="button" class="btn" id="list-empty-start-scan-btn" title="${esc(isLocalScanActive() ? 'Stop the current scan.' : 'Start a scan.')}">${esc(isLocalScanActive() ? 'Stop Scan' : 'Start Scan')}</button>
            </div>
          </div>
        `;
        document.getElementById('list-empty-choose-folder-btn')?.addEventListener('click', () => {
          openAddMusicSourceModal();
        });
        document.getElementById('list-empty-start-scan-btn')?.addEventListener('click', () => {
          void triggerScan();
        });
        syncAddMusicUi();
        renderBulkToolbar();
        listEl.scrollTop = previousScrollTop;
        return;
      }
      if (!sorted.length) {
        listIsVirtualized = false;
        listEl.innerHTML = `
          <div class="empty empty-state">
            <strong>No tracks match this view.</strong>
            <span>Clear the current scope or filters to get back to the full collection.</span>
            <div class="empty-actions">
              <button type="button" class="btn" id="list-empty-clear-scope-btn">Clear Scope</button>
              <button type="button" class="btn" id="list-empty-clear-filters-btn">Clear Filters</button>
            </div>
          </div>
        `;
        document.getElementById('list-empty-clear-scope-btn')?.addEventListener('click', () => {
          activeArtistScope = '';
          activeAlbumScope = '';
          renderBrowseScope();
          renderList(tracks);
        });
        document.getElementById('list-empty-clear-filters-btn')?.addEventListener('click', () => {
          searchEl.value = '';
          bpmMinEl.value = '';
          bpmMaxEl.value = '';
          keyFilterEl.value = '';
          if (showOnlyNoBpmEl) showOnlyNoBpmEl.checked = false;
          if (showPendingGoogleDriveImportsEl) showPendingGoogleDriveImportsEl.checked = false;
          if (hideDuplicateCopiesEl) {
            hideDuplicateCopiesEl.checked = false;
            preferences.hideDuplicateCopies = false;
            savePreferences();
          }
          hideUnknownArtistsEl.checked = false;
          activeQuickFilter = '';
          renderQuickFilters();
          void loadTracks();
        });
        renderBulkToolbar();
        listEl.scrollTop = previousScrollTop;
        document.getElementById('statusbar-select-all-visible-btn')?.addEventListener('click', () => {
          selectAllVisibleTracks();
        });
        return;
      }
      listIsVirtualized = shouldVirtualizeList(sorted.length);
      if (listIsVirtualized) renderVisibleTrackWindow(sorted, previousScrollTop);
      else renderTrackRows(sorted);
      listEl.scrollTop = previousScrollTop;
      document.getElementById('statusbar-select-all-visible-btn')?.addEventListener('click', () => {
        selectAllVisibleTracks();
      });
      renderBulkToolbar();
      updateNowPlayingBar();
    }

    // ── BPM editing ───────────────────────────────────────────────────────────
    async function saveBpm(trackId: number, newBpm: number) {
      const roundedBpm = Math.round(newBpm);
      const res = await fetch(`/api/tracks/${trackId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bpm: roundedBpm }),
      });
      if (!res.ok) throw new Error('Could not save BPM.');
      // Update local tracks array
      const idx = tracks.findIndex((t) => t.id === trackId);
      if (idx !== -1) {
        tracks[idx] = { ...tracks[idx], bpm_override: roundedBpm, effective_bpm: roundedBpm };
        renderList(tracks);
      }
      if (selectedDetailTrackId === trackId || activeTrackId === trackId) {
        await loadTrackDetail(String(trackId), false);
      }
    }

    function adjustTapBpm(multiplier: number) {
      if (tapBpmValue <= 0) return;
      tapBpmValue = Math.max(1, Math.round((tapBpmValue * multiplier) * 10) / 10);
      tapBpmTapTimes = [];
      if (tapBpmStatusEl) {
        tapBpmStatusEl.textContent = multiplier > 1
          ? 'BPM doubled. Save it if it matches the groove.'
          : 'BPM halved. Save it if it matches the groove.';
      }
      updateTapBpmUi();
    }

    function attachBpmEdit(trackId: number) {
      const display = document.getElementById(`bpm-display-${trackId}`);
      if (!display) return;
      display.addEventListener('click', () => {
        const current = display.dataset.bpm ?? '';
        display.outerHTML = `<input class="bpm-input-inline" id="bpm-input-${trackId}" value="${esc(current)}" />`;
        const input = document.getElementById(`bpm-input-${trackId}`) as HTMLInputElement;
        input.focus();
        input.select();
        const commit = async () => {
          try {
            const val = parseFloat(input.value);
            if (!isNaN(val) && val > 0) await saveBpm(trackId, val);
          } catch {
            showToast('Could not save BPM.', 'error');
          }
          const res = await fetch(`/api/tracks/${trackId}`);
          if (res.ok) renderDetail(await res.json());
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
          if (e.key === 'Escape') {
            input.removeEventListener('blur', commit);
            fetch(`/api/tracks/${trackId}`).then((r) => r.json()).then(renderDetail);
          }
        });
      });
    }

    function sectionStateKey(trackId: number, section: string): string {
      return `${trackId}:${section}`;
    }

    function isDetailSectionCollapsed(trackId: number, section: string): boolean {
      const key = sectionStateKey(trackId, section);
      if (!(key in detailSectionCollapsed)) {
        return section === 'metadata-editor' || section === 'cover-match';
      }
      return Boolean(detailSectionCollapsed[key]);
    }

    function setDetailSectionCollapsed(trackId: number, section: string, collapsed: boolean) {
      detailSectionCollapsed[sectionStateKey(trackId, section)] = collapsed;
    }

    function scanGeneratedReleaseYear(track: Record<string, unknown>): string {
      const direct = Number(track.release_year ?? track.spotify_release_year ?? 0);
      if (Number.isFinite(direct) && direct > 0) return String(Math.round(direct));
      const debugCandidates = [track.album_art_match_debug, track.analysis_debug];
      for (const candidate of debugCandidates) {
        const raw = String(candidate ?? '').trim();
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          const year = Number(parsed.spotify_release_year ?? parsed.release_year ?? 0);
          if (Number.isFinite(year) && year > 0) return String(Math.round(year));
        } catch {
          const match = raw.match(/(?:spotify_)?release_year["'=:\s]+(\d{4})/i) ?? raw.match(/\b(19\d{2}|20\d{2})\b/);
          if (match?.[1]) return match[1];
        }
      }
      return '--';
    }

    function artworkNextTrackMarkup(trackId: number): string {
      const suggestions = filteredNextTracksFor(trackId).slice(0, 3);
      return suggestions.map((item) => `
        <button type="button" class="artwork-modal-next-row" data-track-id="${esc(String(item.id ?? ''))}">
          <strong>${esc(item.artist ?? 'Unknown Artist')} - ${esc(item.title ?? 'Untitled')}</strong>
          <span>${esc(displayBpm(item.effective_bpm, item.id as number))} BPM · ${esc(item.effective_key ?? '--')} · ${esc(item.reason ?? 'Compatible next track')}</span>
        </button>
      `).join('') || '<div class="empty">No close matches available yet.</div>';
    }

    function openArtworkModalForTrack(track: Record<string, unknown>) {
      const artUrl = String(track.album_art_url ?? '').trim();
      if (!artUrl) return;
      const trackId = Number(track.id ?? 0);
      flashElementClass(document.getElementById('detail-hero-cover') as HTMLElement | null, 'is-pressed', 170);
      coverImage.src = artUrl;
      coverTitle.textContent = String(track.spotify_album_name ?? track.album ?? 'Album cover');
      if (coverSubtitle) {
        coverSubtitle.textContent = `${String(track.artist ?? 'Unknown Artist')} - ${String(track.title ?? 'Untitled')}`;
      }
      if (coverTidbits) {
        coverTidbits.innerHTML = `
          <div class="scan-summary-item"><span>BPM</span><strong>${esc(displayBpm(track.effective_bpm ?? track.bpm, trackId))}</strong></div>
          <div class="scan-summary-item"><span>Scale</span><strong>${esc(track.effective_key ?? track.key ?? '--')}</strong></div>
          <div class="scan-summary-item"><span>Release</span><strong>${esc(scanGeneratedReleaseYear(track))}</strong></div>
          <div class="scan-summary-item"><span>Length</span><strong>${esc(formatDuration(track.duration))}</strong></div>
        `;
      }
      if (coverNextTracks) {
        coverNextTracks.innerHTML = artworkNextTrackMarkup(trackId);
        coverNextTracks.querySelectorAll<HTMLElement>('[data-track-id]').forEach((button) => {
          button.addEventListener('click', () => {
            closeModal(coverModal);
            void selectTrack(String(button.dataset.trackId ?? ''), false);
          });
        });
      }
      openModal(coverModal);
    }

    async function addTrackToPlaylist(trackId: number, setId: number) {
      const response = await fetch(`/api/sets/${setId}/tracks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track_id: trackId }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        throw new Error(String(payload.error ?? 'Could not add track to playlist.'));
      }
    }

    async function createPlaylistForTrack(trackId: number, name: string) {
      const cleanName = name.trim();
      if (!cleanName) throw new Error('Playlist name is required.');
      const response = await fetch('/api/sets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        throw new Error(String(payload.error ?? 'Could not create playlist.'));
      }
      const payload = await response.json() as { set?: { id?: number; name?: string } };
      const setId = Number(payload.set?.id ?? 0);
      if (!setId) throw new Error('Could not create playlist.');
      await addTrackToPlaylist(trackId, setId);
      return { setId, name: cleanName };
    }


    // ── Track context menu, preview, mixable search, genre override ─────────
    /** Foreground ink for canvas drawing that follows the light/dark theme. */
    function canvasFg(alpha: number): string {
      return document.documentElement.dataset.theme === 'light' ? `rgba(22,28,43,${alpha})` : `rgba(255,255,255,${alpha})`;
    }

    function trackById(id: number): Record<string, unknown> | null {
      return tracks.find((track) => Number(track.id) === id) ?? null;
    }

    function localPathForTrack(track: Record<string, unknown>): string | null {
      const sources = Array.isArray(track.sources) ? track.sources as Record<string, unknown>[] : [];
      const local = sources.find((source) => String(source.kind ?? '') === 'local' && String(source.path ?? '').trim());
      if (local) return String(local.path);
      const trackPath = String(track.path ?? '').trim();
      if (!trackPath || isGoogleDriveTrackPath(trackPath) || trackPath.startsWith('dropbox:')) return null;
      return trackPath;
    }

    function syncKeyWheelButton() {
      const button = document.getElementById('key-wheel-btn');
      if (!button) return;
      const value = keyFilterEl.value.trim();
      button.classList.toggle('active', Boolean(value));
      button.setAttribute('aria-label', value ? `Key filter: ${value}. Open Camelot wheel` : 'Open Camelot wheel key picker');
    }

    function applyKeyFilter(value: string) {
      keyFilterEl.value = value;
      syncKeyWheelButton();
      renderList(tracks);
      syncActiveTrackRowHighlight();
      renderFilterBar();
    }

    function findMixableTracks(trackId: number) {
      const track = trackById(trackId);
      if (!track) return;
      const key = toCamelot(track.effective_key);
      const bpm = Number(track.effective_bpm ?? 0);
      if (!key && !(bpm > 0)) {
        showToast('This track has no key or BPM yet, so there is nothing to match against.', 'info');
        return;
      }
      keyFilterEl.value = key ? `${key}+` : '';
      bpmMinEl.value = bpm > 0 ? String(Math.floor(bpm * 0.94)) : '';
      bpmMaxEl.value = bpm > 0 ? String(Math.ceil(bpm * 1.06)) : '';
      syncKeyWheelButton();
      renderList(tracks);
      syncActiveTrackRowHighlight();
      renderFilterBar();
      const parts = [key ? `keys that mix from ${key}` : '', bpm > 0 ? `${bpmMinEl.value}–${bpmMaxEl.value} BPM` : ''].filter(Boolean);
      showToast(`Showing ${parts.join(', ')}. Press Esc to clear.`, 'info');
    }

    function syncPreviewRowState() {
      const previewId = currentPreviewTrackId();
      listEl.querySelectorAll<HTMLElement>('.row[data-id]').forEach((row) => {
        row.classList.toggle('previewing', previewId != null && Number(row.dataset.id) === previewId);
      });
    }
    onPreviewChange(() => syncPreviewRowState());

    async function previewTrack(trackId: number) {
      const track = trackById(trackId);
      if (!track) return;
      const ok = await togglePreview({
        trackId,
        url: playbackUrlForTrack(track, trackId),
        duration: Number(track.duration ?? 0) || null,
        mainAudio: document.getElementById('local-audio') as HTMLAudioElement | null,
      });
      if (!ok) showToast('Could not preview this track.', 'error');
    }

    async function setGenreOverride(ids: number[], genre: string) {
      let failed = 0;
      for (const id of ids) {
        const saved = await saveTrackMetadata(id, { genre_override: genre }, { reloadDetail: false });
        if (!saved) failed += 1;
      }
      if (failed) showToast(`Could not set the genre on ${failed} track${failed === 1 ? '' : 's'}.`, 'error');
      else showToast(genre ? `Genre set to ${genre}.` : 'Genre reset to the file tag.', 'success');
      renderFilterBar();
    }

    async function addTracksToPlaylistFromMenu(ids: number[], setId: number) {
      let added = 0;
      for (const id of ids) {
        try {
          await addTrackToPlaylist(id, setId);
          added += 1;
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Could not add track to playlist.', 'error');
          break;
        }
      }
      if (added) {
        const set = sets.find((item) => Number(item.id) === setId);
        showToast(`Added ${added} track${added === 1 ? '' : 's'} to ${String(set?.name ?? 'playlist')}.`, 'success');
        void loadSets();
      }
    }

    function genreSubmenu(ids: number[]): MenuItem[] {
      const items: MenuItem[] = [{ label: 'Use the file tag', run: () => void setGenreOverride(ids, '') }];
      for (const family of GENRE_FAMILIES) {
        items.push({ kind: 'heading', label: family.label });
        for (const genre of family.genres) {
          items.push({ label: genre.name, run: () => void setGenreOverride(ids, genre.name) });
        }
      }
      return items;
    }

    function playlistSubmenu(ids: number[]): MenuItem[] {
      const items: MenuItem[] = sets.map((set) => ({
        label: String(set.name ?? 'Playlist'),
        run: () => void addTracksToPlaylistFromMenu(ids, Number(set.id)),
      }));
      if (!setsLoaded) void loadSets();
      if (items.length) items.push({ kind: 'separator' });
      items.push({
        label: 'New playlist…',
        run: () => {
          const first = trackById(ids[0]);
          openCreatePlaylistModal(ids[0], first ? `${String(first.artist ?? 'New')} set` : 'New playlist');
        },
        disabled: ids.length !== 1,
      });
      return items;
    }

    function openTrackContextMenu(trackId: number, x: number, y: number, returnFocusTo?: HTMLElement | null) {
      const track = trackById(trackId);
      if (!track) return;
      const multi = selectedTrackIds.has(trackId) && selectedTrackIds.size > 1;
      if (multi) {
        const ids = [...selectedTrackIds].filter((id) => Number.isFinite(id));
        openContextMenu({
          x,
          y,
          returnFocusTo,
          items: [
            { kind: 'heading', label: `${ids.length} selected tracks` },
            { label: 'Add to playlist', submenu: playlistSubmenu(ids) },
            { label: 'Set genre', submenu: genreSubmenu(ids) },
            { kind: 'separator' },
            { label: 'Reanalyze BPM', run: () => void reanalyzeBpmBulk(ids) },
            { label: 'Reanalyze artwork', run: () => void reanalyzeArtBulk(ids) },
            { label: 'Clear selection', run: () => { selectedTrackIds.clear(); renderBulkToolbar(); renderList(tracks); } },
            { kind: 'separator' },
            { label: `Delete ${ids.length} tracks…`, shortcut: 'D', danger: true, run: () => openDeleteTracksModal(ids, 'bulk') },
          ],
        });
        return;
      }
      const localPath = localPathForTrack(track);
      const previewing = currentPreviewTrackId() === trackId;
      openContextMenu({
        x,
        y,
        returnFocusTo,
        items: [
          { label: 'Play', shortcut: 'Enter', run: () => void selectTrack(String(trackId), true) },
          { label: previewing ? 'Stop preview' : 'Preview the drop (15s)', shortcut: 'P', run: () => void previewTrack(trackId) },
          { kind: 'separator' },
          { label: 'Add to playlist', submenu: playlistSubmenu([trackId]) },
          { label: 'Find mixable tracks', run: () => findMixableTracks(trackId) },
          { label: 'Set genre', submenu: genreSubmenu([trackId]) },
          { label: 'Edit metadata…', shortcut: 'E', run: () => void selectTrack(String(trackId), false).then(() => openEditMetadataModal()) },
          { kind: 'separator' },
          { label: 'Reanalyze BPM', run: () => void reanalyzeBpmBulk([trackId]) },
          { label: 'Reanalyze artwork', run: () => void reanalyzeArtBulk([trackId]) },
          { label: 'Reveal in Finder', disabled: !localPath, run: () => { if (localPath) void adapter.showItemInFolder(localPath); } },
          { label: 'Copy file path', shortcut: 'C', run: () => void writeTextToClipboard(String(localPath ?? track.path ?? '')).then(() => showToast('Path copied.', 'success')) },
          { kind: 'separator' },
          { label: 'Delete…', shortcut: 'D', danger: true, run: () => openDeleteTracksModal([trackId], 'single') },
        ],
      });
    }

    // ── Command palette additions ────────────────────────────────────────────
    async function openPlaylistById(setId: number, then?: (head: HTMLElement) => void) {
      openPanel('sets');
      const selector = `.set-item-head[data-set-id="${setId}"]`;
      const started = Date.now();
      while (Date.now() - started < 4000) {
        const head = setsPanel.querySelector<HTMLElement>(selector);
        if (head) {
          const list = document.getElementById(`set-tracks-${setId}`);
          if (!list || list.style.display === 'none') head.click();
          head.scrollIntoView({ block: 'nearest' });
          then?.(head);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      showToast('Could not open that playlist.', 'error');
    }

    function paletteFeatureCommands(): Array<{ label: string; meta: string; run: () => void }> {
      const items: Array<{ label: string; meta: string; run: () => void }> = [];
      const active = activeTrack();
      if (active) {
        const activeId = Number(active.id);
        items.push({ label: 'Find Mixable Tracks', meta: `For ${String(active.title ?? 'selected track')}`, run: () => findMixableTracks(activeId) });
        items.push({ label: 'Preview Drop', meta: 'Selected track · P', run: () => void previewTrack(activeId) });
      }
      items.push({ label: 'Pick Key on Camelot Wheel', meta: 'Filter', run: () => document.getElementById('key-wheel-btn')?.click() });
      const resolvedTheme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
      items.push({
        label: resolvedTheme === 'light' ? 'Switch to Dark Theme' : 'Switch to Light Theme',
        meta: 'Appearance',
        run: () => {
          preferences.theme = resolvedTheme === 'light' ? 'dark' : 'light';
          savePreferences();
          applyTheme(preferences.theme);
          if (currentPanel === 'library') renderLibraryPanel();
        },
      });
      if (!isEmptyFilter(currentFilterSnapshot())) {
        items.push({ label: 'Save Current Filters', meta: 'Saved filter', run: () => { savingFilterDraft = true; renderFilterBar(true); } });
      }
      for (const filter of savedFilters) {
        items.push({ label: filter.name, meta: 'Saved filter', run: () => applySavedFilter(filter) });
      }
      const genreCounts = new Map<string, number>();
      for (const track of tracks) {
        const info = trackGenreInfo(track);
        if (info) genreCounts.set(info.genre, (genreCounts.get(info.genre) ?? 0) + 1);
      }
      for (const [genre, count] of [...genreCounts.entries()].sort((a, b) => b[1] - a[1])) {
        items.push({ label: `Genre: ${genre}`, meta: `Filter · ${count} tracks`, run: () => { openPanel('track'); setGenreFilter(genre); } });
      }
      for (const set of sets) {
        const setId = Number(set.id);
        const name = String(set.name ?? 'Playlist');
        items.push({ label: `Playlist: ${name}`, meta: `${Number(set.track_count ?? 0)} tracks · Open`, run: () => void openPlaylistById(setId) });
        items.push({
          label: `Export: ${name}`,
          meta: 'Rekordbox XML, M3U8, text',
          run: () => void openPlaylistById(setId, (head) => {
            const rect = head.getBoundingClientRect();
            openExportMenu(setId, rect.left + 16, rect.bottom, head);
          }),
        });
      }
      return items;
    }

    // ── Playlist export ──────────────────────────────────────────────────────
    function libraryTracksSnapshot(): Record<string, unknown>[] {
      return tracks;
    }

    async function exportSet(setId: number, format: 'rekordbox' | 'm3u8' | 'txt') {
      const response = await fetch(`/api/sets/${setId}/export?format=${format}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
      if (!response.ok) {
        showToast(String(payload.error ?? 'Could not export the playlist.'), 'error');
        return;
      }
      const included = Number(payload.included ?? 0);
      const skipped = Number(payload.skipped ?? 0);
      if (!included) {
        showToast(skipped ? 'Every track in this playlist is cloud-only, and this format needs local files. Try the text tracklist.' : 'This playlist is empty.', 'info');
        return;
      }
      try {
        const result = await adapter.saveTextFile(String(payload.file_name ?? 'playlist.txt'), String(payload.content ?? ''));
        if (!result.saved) return;
        const where = result.path ? ` to ${result.path.split('/').pop()}` : '';
        const note = skipped ? ` ${skipped} cloud-only track${skipped === 1 ? ' was' : 's were'} left out because this format needs local files.` : '';
        showToast(`Exported ${included} track${included === 1 ? '' : 's'}${where}.${note}`, 'success');
      } catch (error) {
        showToast(error instanceof Error ? error.message : 'Could not save the export.', 'error');
      }
    }

    function openExportMenu(setId: number, x: number, y: number, returnFocusTo?: HTMLElement | null) {
      openContextMenu({
        x,
        y,
        returnFocusTo,
        items: [
          { kind: 'heading', label: 'Export playlist as' },
          { label: 'Rekordbox XML', run: () => void exportSet(setId, 'rekordbox') },
          { label: 'M3U8 (Serato, Traktor, VirtualDJ, Engine)', run: () => void exportSet(setId, 'm3u8') },
          { label: 'Tracklist text', run: () => void exportSet(setId, 'txt') },
        ],
      });
    }

    // ── Filter bar: genre filter + saved smart filters ───────────────────────
    function currentFilterSnapshot(): Omit<SavedFilter, 'id' | 'name'> {
      return {
        search: searchEl.value.trim(),
        bpmMin: bpmMinEl.value.trim(),
        bpmMax: bpmMaxEl.value.trim(),
        key: keyFilterEl.value.trim(),
        quickFilter: activeQuickFilter,
        genre: activeGenreFilter,
      };
    }

    function filterMatchesSnapshot(filter: SavedFilter): boolean {
      const now = currentFilterSnapshot();
      return now.search === filter.search && now.bpmMin === filter.bpmMin && now.bpmMax === filter.bpmMax
        && now.key === filter.key && now.quickFilter === filter.quickFilter && now.genre === filter.genre;
    }

    function setGenreFilter(value: string) {
      activeGenreFilter = value;
      renderList(tracks);
      syncActiveTrackRowHighlight();
      renderFilterBar(true);
    }

    function applySavedFilter(filter: SavedFilter) {
      const searchChanged = searchEl.value.trim() !== filter.search;
      searchEl.value = filter.search;
      bpmMinEl.value = filter.bpmMin;
      bpmMaxEl.value = filter.bpmMax;
      keyFilterEl.value = filter.key;
      activeQuickFilter = filter.quickFilter;
      activeGenreFilter = filter.genre;
      syncKeyWheelButton();
      renderQuickFilters();
      if (searchChanged) void loadTracks(filter.search);
      else renderList(tracks);
      renderFilterBar(true);
    }

    function clearAllSongFilters() {
      searchEl.value = '';
      bpmMinEl.value = '';
      bpmMaxEl.value = '';
      keyFilterEl.value = '';
      activeQuickFilter = '';
      activeGenreFilter = '';
      syncKeyWheelButton();
      renderQuickFilters();
      void loadTracks();
      renderFilterBar(true);
    }

    // ── Genre toggles, markings switch and online lookup status ─────────────
    const genreStripOpenKey = 'dj-assist-genre-strip-open';
    let genreStripOpen = (() => {
      try { return localStorage.getItem(genreStripOpenKey) !== '0'; } catch { return true; }
    })();

    function genreCounts(): { counts: Map<string, number>; untagged: number } {
      const counts = new Map<string, number>();
      let untagged = 0;
      for (const track of tracks) {
        const label = trackGenreLabel(track);
        if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
        else untagged += 1;
      }
      return { counts, untagged };
    }

    function genreToggleStripMarkup(): string {
      const active = new Set(genreFilterParts(activeGenreFilter).map((part) => part.toLowerCase()));
      const { counts, untagged } = genreCounts();
      const chips = [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([genre, count]) => {
          const info = trackGenreInfo({ genre_override: genre });
          const on = active.has(genre.toLowerCase());
          const style = info ? ` style="${genreColorStyle(info.color)}"` : '';
          return `<button type="button" class="genre-toggle ${on ? 'on' : ''} ${info ? '' : 'plain'}" data-genre-toggle="${esc(genre)}" aria-pressed="${on}"${style}><i></i>${esc(genre)}<span class="genre-toggle-count">${count}</span></button>`;
        });
      if (untagged) {
        const on = active.has('none');
        const pending = genreLookupActive();
        chips.push(`<button type="button" class="genre-toggle missing ${on ? 'on' : ''}" data-genre-toggle="none" aria-pressed="${on}"><i></i>${pending ? 'Finding genre…' : 'No genre'}<span class="genre-toggle-count">${untagged}</span></button>`);
      }
      return chips.join('');
    }

    function renderGenreToggleStrip() {
      const strip = document.getElementById('genre-toggle-strip');
      if (!strip) return;
      const hasGenres = tracks.length > 0;
      strip.hidden = !genreStripOpen || !hasGenres;
      if (strip.hidden) return;
      const active = genreFilterParts(activeGenreFilter).length > 0;
      strip.innerHTML = `<span class="genre-toggle-label">Show only</span>${genreToggleStripMarkup()}${active ? '<button type="button" class="genre-toggle clear" data-genre-toggle-clear>All genres</button>' : ''}`;
    }

    document.getElementById('genre-toggle-strip')?.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const genreToggle = target.closest<HTMLElement>('[data-genre-toggle]');
      if (genreToggle) toggleGenreInFilter(genreToggle.dataset.genreToggle ?? '');
      else if (target.closest('[data-genre-toggle-clear]')) setGenreFilter('');
    });

    function toggleGenreInFilter(genre: string) {
      const parts = genreFilterParts(activeGenreFilter);
      const index = parts.findIndex((part) => part.toLowerCase() === genre.toLowerCase());
      if (index >= 0) parts.splice(index, 1);
      else parts.push(genre);
      setGenreFilter(parts.join(','));
    }

    function setGenreDisplay(mode: GenreDisplayMode) {
      preferences.genreDisplay = mode;
      if (mode !== 'off') preferences.genreDisplayOn = mode;
      savePreferences();
      renderList(tracks);
      renderFilterBar(true);
      const select = document.getElementById('pref-genre-display') as HTMLSelectElement | null;
      if (select) select.value = mode;
    }

    function setGenreColor(genre: string, color: string, options: { live?: boolean } = {}) {
      if (!/^#[0-9a-f]{6}$/i.test(color)) return;
      const fallback = defaultGenreColor(genre);
      const next = { ...preferences.genreColors };
      if (fallback && fallback.toLowerCase() === color.toLowerCase()) delete next[genre];
      else next[genre] = color;
      preferences.genreColors = next;
      setGenreColorOverrides(next);
      genreColorsSignature = JSON.stringify(next);
      renderList(tracks);
      if (!options.live) {
        savePreferences();
        renderFilterBar(true);
        const reset = document.getElementById('genre-colors-reset') as HTMLButtonElement | null;
        if (reset) reset.disabled = Object.keys(next).length === 0;
      }
    }

    function genreLookupActive(): boolean {
      return preferences.genreLookup && (genreLookupState?.state === 'running' || genreLookupState?.state === 'waiting');
    }

    function isGenreLookupPending(track: Record<string, unknown>): boolean {
      return genreLookupActive() && track.genre_lookup == null && !trackGenreLabel(track);
    }

    function renderGenreLookupStatus() {
      const el = document.getElementById('genre-lookup-status');
      if (!el) return;
      const state = genreLookupState;
      if (!preferences.genreLookup || !state || state.state === 'idle') {
        el.hidden = true;
        return;
      }
      el.hidden = false;
      el.dataset.state = state.state;
      if (state.state === 'waiting') {
        el.textContent = 'Genres: reading tags…';
        el.title = 'Reading genre tags from your files before looking up the rest online.';
      } else if (state.state === 'running') {
        el.textContent = `Finding genres ${state.done} / ${state.total}`;
        el.title = `Looking up genres online for tracks without a genre tag. Found ${state.found} so far.`;
        el.style.setProperty('--progress', `${state.total ? Math.round((state.done / state.total) * 100) : 0}%`);
      } else if (state.state === 'done') {
        el.textContent = `Genres found for ${state.found} of ${state.total}`;
        el.title = 'Online genre lookup finished. Tracks still without a genre can be set by hand (right-click).';
      } else {
        el.textContent = 'Genre lookup paused';
        el.title = `${state.message || 'The online genre lookup stopped.'} It retries later.`;
      }
    }

    async function fetchGenreLookupStatus(method: 'GET' | 'POST') {
      try {
        const res = await fetch('/api/genres/lookup', { method });
        const body = await res.json().catch(() => null) as { status?: typeof genreLookupState } | null;
        if (body?.status) genreLookupState = body.status;
      } catch {
        /* status stays as it was */
      }
    }

    /** Start the online lookup when tracks lack a genre, then poll its progress. */
    async function maybeStartGenreLookup(force = false) {
      if (!preferences.genreLookup) return;
      if (genreLookupRequested && !force) return;
      genreLookupRequested = true;
      await fetchGenreLookupStatus('POST');
      renderGenreLookupStatus();
      scheduleGenreLookupPoll();
    }

    function scheduleGenreLookupPoll() {
      if (genreLookupPollTimer) clearTimeout(genreLookupPollTimer);
      if (!genreLookupActive()) return;
      genreLookupPollTimer = setTimeout(async () => {
        genreLookupPollTimer = null;
        const before = genreLookupState;
        await fetchGenreLookupStatus(before?.state === 'waiting' ? 'POST' : 'GET');
        renderGenreLookupStatus();
        const finished = before && genreLookupState && before.state !== genreLookupState.state && !genreLookupActive();
        // Refresh the list as genres arrive (every 15s) and once at the end.
        if (finished || (genreLookupState && genreLookupState.found > (before?.found ?? 0) && Date.now() - genreLookupReloadedAt > 15_000)) {
          genreLookupReloadedAt = Date.now();
          await loadTracks(searchEl.value.trim());
        }
        if (finished) {
          renderFilterBar(true);
          if (genreLookupState?.state === 'done') {
            setTimeout(() => {
              if (genreLookupState?.state === 'done') {
                genreLookupState = { ...genreLookupState, state: 'idle' };
                renderGenreLookupStatus();
              }
            }, 20_000);
          }
        }
        scheduleGenreLookupPoll();
      }, 2000);
    }

    function renderFilterBar(force = false) {
      if (!quickFilterBarEl) return;
      // Background refreshes must not close the genre dropdown or wipe a
      // half-typed filter name; user actions inside the bar pass force.
      const focused = document.activeElement as HTMLElement | null;
      if (!force && focused && quickFilterBarEl.contains(focused) && focused.matches('select, input')) return;
      const snapshot = currentFilterSnapshot();
      const canSave = !isEmptyFilter(snapshot);
      const chips = savedFilters.map((filter) => `
        <span class="saved-filter-chip ${filterMatchesSnapshot(filter) ? 'active' : ''}">
          <button type="button" class="saved-filter-apply" data-saved-filter="${esc(filter.id)}" title="${esc(describeFilter(filter))}">${esc(filter.name)}</button>
          <button type="button" class="saved-filter-remove" data-remove-filter="${esc(filter.id)}" aria-label="Delete saved filter ${esc(filter.name)}">×</button>
        </span>`).join('');
      const saveControl = savingFilterDraft
        ? `<span class="saved-filter-draft"><input id="saved-filter-name" maxlength="60" placeholder="${esc(describeFilter(snapshot))}" aria-label="Saved filter name" /><button type="button" class="btn" id="saved-filter-confirm">Save</button><button type="button" class="btn secondary" id="saved-filter-cancel">Cancel</button></span>`
        : `<button type="button" class="chip nav-chip saved-filter-new" id="saved-filter-new" ${canSave ? '' : 'disabled title="Set a search, BPM, key or genre filter first"'}>+ Save filter</button>`;
      const anyActive = canSave;
      const markingsOn = preferences.genreDisplay !== 'off';
      const genreParts = genreFilterParts(activeGenreFilter);
      const genreSummary = genreParts.length
        ? `Genres: ${genreParts.map((part) => (part === 'none' ? 'No genre' : part)).join(', ')}`
        : 'Genres';
      quickFilterBarEl.innerHTML = `
        <button type="button" class="chip nav-chip genre-strip-toggle ${genreParts.length ? 'active' : ''}" id="genre-strip-toggle" aria-expanded="${genreStripOpen}" title="Show or hide the genre filter toggles">${esc(genreSummary)} ${genreStripOpen ? '▴' : '▾'}</button>
        <button type="button" class="chip nav-chip genre-markings-toggle ${markingsOn ? 'active' : ''}" id="genre-markings-toggle" aria-pressed="${markingsOn}" title="Show or hide genre colours and labels in the songs list">Genre colours: ${markingsOn ? 'On' : 'Off'}</button>
        ${chips}
        ${saveControl}
        ${anyActive ? '<button type="button" class="chip nav-chip subtle" id="clear-song-filters">Clear filters</button>' : ''}
      `;
      renderGenreToggleStrip();
      if (savingFilterDraft) requestAnimationFrame(() => document.getElementById('saved-filter-name')?.focus());
    }

    function commitSavedFilterDraft() {
      const input = document.getElementById('saved-filter-name') as HTMLInputElement | null;
      const snapshot = currentFilterSnapshot();
      const name = (input?.value.trim() || describeFilter(snapshot)).slice(0, 60);
      savedFilters = [...savedFilters, { id: newFilterId(), name, ...snapshot }];
      storeSavedFilters(savedFilters);
      savingFilterDraft = false;
      renderFilterBar(true);
      showToast(`Saved filter “${name}”.`, 'success');
    }

    quickFilterBarEl?.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('#genre-strip-toggle')) {
        genreStripOpen = !genreStripOpen;
        try { localStorage.setItem(genreStripOpenKey, genreStripOpen ? '1' : '0'); } catch { /* ignore */ }
        renderFilterBar(true);
        return;
      }
      if (target.closest('#genre-markings-toggle')) {
        setGenreDisplay(preferences.genreDisplay === 'off' ? preferences.genreDisplayOn : 'off');
        showToast(preferences.genreDisplay === 'off' ? 'Genre colours hidden.' : 'Genre colours shown.', 'info');
        return;
      }
      const apply = target.closest<HTMLElement>('[data-saved-filter]');
      if (apply) {
        const filter = savedFilters.find((item) => item.id === apply.dataset.savedFilter);
        if (filter) {
          if (filterMatchesSnapshot(filter)) clearAllSongFilters();
          else applySavedFilter(filter);
        }
        return;
      }
      const remove = target.closest<HTMLElement>('[data-remove-filter]');
      if (remove) {
        savedFilters = savedFilters.filter((item) => item.id !== remove.dataset.removeFilter);
        storeSavedFilters(savedFilters);
        renderFilterBar(true);
        return;
      }
      if (target.closest('#saved-filter-new')) {
        savingFilterDraft = true;
        renderFilterBar(true);
        return;
      }
      if (target.closest('#saved-filter-confirm')) {
        commitSavedFilterDraft();
        return;
      }
      if (target.closest('#saved-filter-cancel')) {
        savingFilterDraft = false;
        renderFilterBar(true);
        return;
      }
      if (target.closest('#clear-song-filters')) clearAllSongFilters();
    });
    quickFilterBarEl?.addEventListener('keydown', (event) => {
      const target = event.target as HTMLElement;
      if (target.id !== 'saved-filter-name') return;
      if (event.key === 'Enter') {
        event.preventDefault();
        commitSavedFilterDraft();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        savingFilterDraft = false;
        renderFilterBar(true);
      }
    });

    document.getElementById('key-wheel-btn')?.addEventListener('click', (event) => {
      const anchor = event.currentTarget as HTMLElement;
      if (isCamelotWheelOpen()) {
        closeCamelotWheel();
        return;
      }
      openCamelotWheel({
        anchor,
        selected: keyFilterEl.value.trim().replace(/\+$/, '') || toCamelot(activeTrack()?.effective_key) || null,
        tracks,
        onPick: (key) => applyKeyFilter(`${key}+`),
        onClear: () => applyKeyFilter(''),
      });
    });

    function appearanceSettingsMarkup(): string {
      return `
        <section class="library-card appearance-card">
          <div class="scan-log-head"><strong>Appearance</strong></div>
          <label class="preference-field">
            <span>Theme</span>
            <select id="pref-theme">
              <option value="system" ${preferences.theme === 'system' ? 'selected' : ''}>Match macOS</option>
              <option value="dark" ${preferences.theme === 'dark' ? 'selected' : ''}>Dark</option>
              <option value="light" ${preferences.theme === 'light' ? 'selected' : ''}>Light</option>
            </select>
          </label>
          <label class="preference-field">
            <span>Genre colours in the songs list</span>
            <select id="pref-genre-display">
              ${GENRE_DISPLAY_MODES.map((mode) => `<option value="${mode.value}" ${preferences.genreDisplay === mode.value ? 'selected' : ''}>${esc(mode.label)}</option>`).join('')}
            </select>
          </label>
          <label class="preference-toggle">
            <input type="checkbox" id="pref-genre-lookup" ${preferences.genreLookup ? 'checked' : ''} />
            <span>Look up missing genres online (Deezer and MusicBrainz; only artist and title are sent)</span>
          </label>
          <div class="genre-legend" aria-label="Genre colours">
            ${GENRE_FAMILIES.map((family) => `<div class="genre-legend-family"><strong>${esc(family.label)}</strong>${family.genres.map((genre) => {
              const color = preferences.genreColors[genre.name] ?? genre.color;
              return `<div class="genre-legend-swatch"><input type="color" value="${esc(color)}" data-genre-color="${esc(genre.name)}" aria-label="Colour for ${esc(genre.name)}" /><button type="button" data-genre-legend="${esc(genre.name)}" title="Show only ${esc(genre.name)} tracks">${esc(genre.name)}</button></div>`;
            }).join('')}</div>`).join('')}
          </div>
          <div class="buttons"><button type="button" class="btn secondary" id="genre-colors-reset" ${Object.keys(preferences.genreColors).length ? '' : 'disabled'}>Reset colours</button></div>
          <div class="scan-preflight subtle">Genres come from your own setting first, then the file's genre tag, then the online lookup, and are always shown in English. Click a colour to change it, or a name to show only that genre. Right-click a track to set its genre by hand.</div>
        </section>`;
    }

    libraryPanel.addEventListener('change', (event) => {
      const target = event.target as HTMLSelectElement | null;
      if (!target) return;
      if (target.id === 'pref-theme') {
        preferences.theme = parseThemePreference(target.value);
        savePreferences();
        applyTheme(preferences.theme);
      } else if (target.id === 'pref-genre-display') {
        setGenreDisplay(parseGenreDisplayMode(target.value));
      } else if (target.id === 'pref-genre-lookup') {
        preferences.genreLookup = (target as unknown as HTMLInputElement).checked;
        savePreferences();
        if (preferences.genreLookup) void maybeStartGenreLookup(true);
        renderGenreLookupStatus();
        renderList(tracks);
      } else if (target.dataset.genreColor) {
        setGenreColor(target.dataset.genreColor, target.value);
      }
    });
    libraryPanel.addEventListener('input', (event) => {
      const target = event.target as HTMLInputElement | null;
      if (target?.dataset.genreColor) setGenreColor(target.dataset.genreColor, target.value, { live: true });
    });
    detailEl.addEventListener('click', (event) => {
      const chip = (event.target as HTMLElement).closest<HTMLElement>('[data-genre-chip]');
      if (!chip) return;
      setGenreFilter(chip.dataset.genreChip ?? '');
      showToast(`Showing ${chip.dataset.genreChip} tracks.`, 'info');
    });
    libraryPanel.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).closest('#genre-colors-reset')) {
        preferences.genreColors = {};
        savePreferences();
        setGenreColorOverrides(preferences.genreColors);
        genreColorsSignature = '';
        renderList(tracks);
        renderFilterBar(true);
        libraryPanel.querySelectorAll<HTMLInputElement>('[data-genre-color]').forEach((input) => {
          input.value = defaultGenreColor(input.dataset.genreColor ?? '') ?? input.value;
        });
        (document.getElementById('genre-colors-reset') as HTMLButtonElement | null)?.setAttribute('disabled', '');
        return;
      }
      const swatch = (event.target as HTMLElement).closest<HTMLElement>('[data-genre-legend]');
      if (!swatch) return;
      openPanel('track');
      setGenreFilter(swatch.dataset.genreLegend ?? '');
    });

    function openCreatePlaylistModal(trackId: number, suggestedName: string) {
      pendingNewSetTrackId = trackId;
      pendingNewSetSuggestedName = suggestedName.trim() || 'New playlist';
      if (detailNewSetNameInput) {
        detailNewSetNameInput.value = pendingNewSetSuggestedName;
      }
      if (newSetModalStatusEl) {
        newSetModalStatusEl.textContent = 'Enter a name, then create the playlist.';
        newSetModalStatusEl.dataset.state = 'idle';
      }
      openModal(newSetModal);
      requestAnimationFrame(() => {
        detailNewSetNameInput?.focus();
        detailNewSetNameInput?.select();
      });
    }

    async function createPlaylistFromModal() {
      if (pendingNewSetTrackId == null) return;
      const name = detailNewSetNameInput?.value.trim() || pendingNewSetSuggestedName;
      if (!name) {
        if (newSetModalStatusEl) {
          newSetModalStatusEl.textContent = 'Playlist name is required.';
          newSetModalStatusEl.dataset.state = 'error';
        }
        detailNewSetNameInput?.focus();
        return;
      }
      if (createNewSetModalBtn) {
        createNewSetModalBtn.disabled = true;
        createNewSetModalBtn.textContent = 'Creating…';
      }
      if (newSetModalStatusEl) {
        newSetModalStatusEl.textContent = 'Creating playlist and adding the track…';
        newSetModalStatusEl.dataset.state = 'saving';
      }
      try {
        const created = await createPlaylistForTrack(pendingNewSetTrackId, name);
        await loadSets();
        const detailSetSelect = document.getElementById('set-select') as HTMLSelectElement | null;
        if (detailSetSelect) {
          detailSetSelect.innerHTML = sets.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
          detailSetSelect.value = String(created.setId);
        }
        if (currentPanel === 'sets') {
          await renderSetsPanel();
        }
        showToast(`Created playlist "${name}" and added the track.`, 'success');
        closeModal(newSetModal);
      } catch (error) {
        if (newSetModalStatusEl) {
          newSetModalStatusEl.textContent = error instanceof Error ? error.message : 'Could not create playlist.';
          newSetModalStatusEl.dataset.state = 'error';
        }
        showToast(error instanceof Error ? error.message : 'Could not create playlist.', 'error');
      } finally {
        if (createNewSetModalBtn) {
          createNewSetModalBtn.disabled = false;
          createNewSetModalBtn.textContent = 'Create';
        }
      }
    }

    // ── Track detail ──────────────────────────────────────────────────────────
    // Listeners the detail pane adds to #local-audio belong to one render. The
    // element is reused across renders of the same track, so each render first
    // drops the previous render's listeners (otherwise "ended" would advance
    // several tracks and waveform handlers would pile up).
    const audioListenerScopes = new WeakMap<HTMLAudioElement, AbortController>();
    const scopedAudioElements = new WeakSet<HTMLAudioElement>();

    function beginAudioListenerScope(audio: HTMLAudioElement) {
      audioListenerScopes.get(audio)?.abort();
      audioListenerScopes.set(audio, new AbortController());
      if (scopedAudioElements.has(audio)) return;
      scopedAudioElements.add(audio);
      const addListener = audio.addEventListener.bind(audio);
      audio.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
        const base: AddEventListenerOptions = typeof options === 'boolean' ? { capture: options } : { ...(options ?? {}) };
        const scope = audioListenerScopes.get(audio);
        if (scope && !base.signal) base.signal = scope.signal;
        if (listener) addListener(type, listener, base);
      }) as typeof audio.addEventListener;
    }

    function renderDetail(payload: Record<string, unknown>) {
      const track = payload.track as Record<string, unknown>;
      const otherTracks = relatedArtistTracks(track);
      const albums = artistAlbums(String(track.artist ?? ''));
      const coverUrl = (track.album_art_url as string) || '';
      const coverLabel = (track.album ?? track.title ?? 'Unknown') as string;
      const trackId = track.id as number;
      const streamProbeUrl = `/api/tracks/${trackId}/stream`;
      const trackPath = String(track.path ?? '');
      const isGoogleDriveTrack = isGoogleDriveTrackPath(trackPath);
      const isCloudTrack = isGoogleDriveTrack || trackPath.startsWith('dropbox:');
      const playbackUrl = isCloudTrack ? streamProbeUrl : (adapter.mediaUrlForPath?.(trackPath) || streamProbeUrl);
      nextTracksByTrackId[trackId] = Array.isArray(payload.next_tracks) ? payload.next_tracks as Record<string, unknown>[] : [];
      const mult = getMult(trackId);
      const trackTags = Array.isArray(track.custom_tags) ? track.custom_tags as string[] : [];
      const nextPageSize = 10;
      const initialNextTracks = filteredNextTracksFor(trackId);
      const nextPageCount = Math.max(1, Math.ceil(initialNextTracks.length / nextPageSize));
      const currentNextPage = Math.min(nextTracksPageByTrackId[trackId] ?? 0, nextPageCount - 1);
      nextTracksPageByTrackId[trackId] = currentNextPage;
      const pagedNextTracks = initialNextTracks.slice(currentNextPage * nextPageSize, (currentNextPage + 1) * nextPageSize);
      const currentDetailMode = detailMode(trackId);
      const nextCollapsed = isDetailSectionCollapsed(trackId, 'next-tracks');
      const artistCollapsed = isDetailSectionCollapsed(trackId, 'artist-tracks');
      const metadataCollapsed = isDetailSectionCollapsed(trackId, 'metadata-editor');
      const coverCollapsed = isDetailSectionCollapsed(trackId, 'cover-match');
      const coverReviewStatus = String(track.album_art_review_status ?? (track.album_art_url ? 'approved' : 'missing'));
      const coverReviewNotes = String(track.album_art_review_notes ?? '');
      const coverSource = String(track.album_art_source ?? (track.album_art_url ? 'unknown' : 'none'));
      const coverConfidence = Number(track.album_art_confidence ?? 0);
      const coverStatusClass = coverReviewStatus === 'approved' ? 'success' : coverReviewStatus === 'missing' ? 'subtle' : 'warn';
      const artworkCandidates = (() => {
        type ArtworkCandidate = { url: string; label: string; provider: string; source: string; width: number | undefined; height: number | undefined };
        const pushCandidate = (
          output: ArtworkCandidate[],
          seen: Set<string>,
          candidate: Partial<ArtworkCandidate> & { url?: string | null },
        ) => {
          const url = String(candidate.url ?? '').trim();
          if (!url || seen.has(url)) return;
          seen.add(url);
          output.push({
            url,
            label: String(candidate.label ?? 'Album art'),
            provider: String(candidate.provider ?? 'candidate'),
            source: String(candidate.source ?? 'candidate'),
            width: candidate.width,
            height: candidate.height,
          });
        };
        const albumGroupKey = String(track.album_group_key ?? '').trim();
        const albumGroupTracks = albumGroupKey
          ? tracks.filter((candidate) => String(candidate.album_group_key ?? '').trim() === albumGroupKey)
          : [];
        const raw = String(track.album_art_match_debug ?? '').trim();
        const output: ArtworkCandidate[] = [];
        const seen = new Set<string>();
        for (const albumTrack of albumGroupTracks) {
          pushCandidate(output, seen, {
            url: String(albumTrack.album_art_url ?? '').trim(),
            label: `${String(albumTrack.artist ?? 'Unknown Artist')} - ${String(albumTrack.title ?? 'Untitled')}`,
            provider: String(albumTrack.album_art_source ?? 'album art'),
            source: `track:${albumTrack.id}`,
          });
        }
        if (!raw) return output;
        try {
          const parsed = JSON.parse(raw) as Record<string, unknown>;
          const candidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
          for (const candidate of candidates) {
            const record = candidate as Record<string, unknown>;
            pushCandidate(output, seen, {
              url: String(record.url ?? '').trim(),
              label: String(record.label ?? 'Album art'),
              provider: String(record.provider ?? 'candidate'),
              source: String(record.source ?? 'candidate'),
              width: Number(record.width ?? 0) || undefined,
              height: Number(record.height ?? 0) || undefined,
            });
          }
          return output;
        } catch {
          return output;
        }
      })();
      artworkCandidateModalTrackId = trackId;
      artworkCandidateModalTrackLabel = `${String(track.artist ?? 'Unknown Artist')} - ${String(track.title ?? 'Untitled')}`;
      artworkCandidateModalCurrentUrl = coverUrl;
      artworkCandidateModalCandidates = artworkCandidates;
      const isSelectedDetailTrack = selectedDetailTrackId === trackId;
      const spotifyMissing = Array.isArray(runtimeHealth?.spotify_missing)
        ? runtimeHealth.spotify_missing.filter((value): value is string => typeof value === 'string')
        : [];
      const spotifyConfigured = Boolean(spotifyRuntimeSummary()?.configured);
      const artDiagnosticMessage = (() => {
        if (!isSelectedDetailTrack || track.album_art_url) return '';
        if (isProdFlavor) {
          if (!spotifyConfigured || spotifyMissing.length) {
            return 'Artwork lookup ran without Spotify and returned no match.';
          }
          return 'Artwork lookup ran and returned no match.';
        }
        if (!spotifyConfigured || spotifyMissing.length) {
          return 'Spotify is not configured, so the scanner is using embedded art and fallback providers only.';
        }
        return 'Artwork lookup is using Spotify plus fallback providers.';
      })();
      const tunebatUrl = tunebatUrlForTrack(track);
      const bpmDisplay = track.effective_bpm
        ? `<span class="bpm-val" id="bpm-display-${trackId}" data-bpm="${track.effective_bpm}" title="Click to edit">${displayBpm(track.effective_bpm, trackId)}</span>`
        : `<span class="bpm-val" id="bpm-display-${trackId}" data-bpm="" title="Click to set BPM">--</span>`;
      const multButtons = `<span class="track-bpm-mult" id="bpm-mult-${trackId}">
        <button data-mult="0.5" class="${mult === 0.5 ? 'active' : ''}">½×</button>
        <button data-mult="1" class="${mult === 1 ? 'active' : ''}">1×</button>
        <button data-mult="2" class="${mult === 2 ? 'active' : ''}">2×</button>
      </span>`;

      const setOptions = sets.map((s) =>
        `<option value="${s.id}">${esc(s.name)}</option>`
      ).join('');

      // Swapping the pane markup below detaches the current #local-audio
      // element. A playing media element keeps playing after it is detached
      // from the document, so leaving it running layers a ghost copy of the
      // track over the fresh element (the song is heard twice). For an element
      // already holding this track, record its live position so the resume
      // logic hands off seamlessly on the fresh element; for anything else,
      // stop it now because nothing will ever resume it.
      const previousAudioEl = document.getElementById('local-audio') as HTMLAudioElement | null;
      const previousAudioMatches = Boolean(
        previousAudioEl && String(previousAudioEl.dataset.trackId ?? '') === String(trackId),
      );
      if (previousAudioEl && previousAudioMatches) {
        try {
          sessionStorage.setItem(`dj-assist-resume-${trackId}`, JSON.stringify({
            time: previousAudioEl.currentTime,
            paused: previousAudioEl.paused,
          }));
        } catch { /* ignore storage failures */ }
      } else if (previousAudioEl) {
        try { previousAudioEl.pause(); } catch { /* best-effort */ }
      }

      detailEl.innerHTML = `
        <div class="hero">
          <div class="hero-art" id="detail-hero-art" style="${coverUrl ? `background-image:url('${esc(coverUrl)}')` : ''}"></div>
          ${coverUrl ? `
            <button type="button" class="hero-cover artwork-open-btn" id="detail-hero-cover" title="Open artwork details">
              <img src="${esc(coverUrl)}" alt="Album cover" />
            </button>
          ` : `
            <div class="hero-cover no-art" id="detail-hero-cover">
              <div class="cover-placeholder"><div class="icon">♪</div><div>No cover</div><small>${esc(coverLabel)}</small></div>
            </div>
          `}
          <div class="hero-copy">
            <h2 id="detail-track-heading"><button type="button" class="nav-link hero-link" data-nav-kind="artist" data-nav-value="${esc(track.artist ?? 'Unknown Artist')}">${esc(track.artist ?? 'Unknown Artist')}</button> - ${esc(track.title ?? 'Untitled')}</h2>
            <div class="meta">
              <span>ID ${track.id}</span>
              <span>${bpmDisplay} BPM ${multButtons}</span>
              <span>${esc(track.effective_key ?? '--')}</span>
              <span><strong>Length</strong> ${formatDuration(track.duration)}</span>
              <span>${formatBitrate(track.bitrate)}</span>
            </div>
            <div class="chips">
              ${trackGenreLabel(track) ? `<button type="button" class="chip nav-chip genre-chip" data-genre-chip="${esc(trackGenreInfo(track)?.genre ?? trackGenreLabel(track))}" style="${trackGenreInfo(track) ? genreColorStyle(trackGenreInfo(track)!.color) : ''}" title="Show all ${esc(trackGenreLabel(track))} tracks">${esc(trackGenreLabel(track))}</button>` : ''}
              ${albumNameFor(track) ? `<button type="button" class="chip nav-chip" data-nav-kind="album" data-nav-value="${esc(albumNameFor(track))}" data-nav-artist="${esc(track.artist ?? '')}">${esc(albumNameFor(track))}</button>` : ''}
              ${trackSourcesMarkup(track)}
              ${track.album_art_url ? '<span class="chip success" id="detail-album-art-chip">Album art</span>' : '<span class="chip subtle" id="detail-album-art-chip">No album art</span>'}
              ${String(track.track_notes ?? '').trim() ? '<span class="chip subtle">Has notes</span>' : ''}
              ${track.analysis_status ? `<span class="chip subtle">${esc(track.analysis_status)}</span>` : ''}
              ${track.bpm_source ? `<span class="chip subtle">BPM ${esc(track.bpm_source)}</span>` : ''}
              ${track.decode_failed === 'true' ? '<span class="chip warn">Unreadable audio</span>' : ''}
            </div>
            ${artDiagnosticMessage ? `<div class="scan-preflight subtle">${esc(artDiagnosticMessage)}</div>` : ''}
          </div>
        </div>
        <div class="detail-inner">
          <div class="detail-sticky-menu">
            <div class="detail-mode-tabs">
              <button type="button" class="detail-mode-tab ${currentDetailMode === 'overview' ? 'active' : ''}" data-detail-mode="overview">Overview</button>
              <button type="button" class="detail-mode-tab ${currentDetailMode === 'match' ? 'active' : ''}" data-detail-mode="match">Match / Metadata</button>
            </div>
            <div class="buttons detail-action-buttons">
              <button class="btn" id="play-btn" type="button"><span class="btn-icon">▶</span> Play</button>
              <button class="btn" id="reanalyze-bpm-btn" type="button">Reanalyze BPM</button>
              <button class="btn" id="reanalyze-art-btn" type="button">Reanalyze Art</button>
              <button class="btn" id="open-tunebat-btn" type="button" title="Open this track on Tunebat">Tunebat</button>
              ${track.youtube_url ? '<button class="btn" id="open-youtube-btn" type="button">YouTube</button>' : ''}
              ${sets.length > 0 ? `
                <div style="display:inline-flex;gap:6px;align-items:center;">
                  <select id="set-select" style="background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:13px;">
                    ${setOptions}
                  </select>
                  <button class="btn" id="add-to-set-btn" type="button">+ Add to playlist</button>
                  <button class="btn secondary" id="create-new-set-btn" type="button">+ New playlist</button>
                  <button class="btn danger" id="delete-track-btn" type="button">Delete</button>
                </div>
              ` : `
                <div style="display:inline-flex;gap:6px;align-items:center;">
                  <button class="btn" id="create-new-set-btn" type="button">+ New playlist</button>
                  <button class="btn danger" id="delete-track-btn" type="button">Delete</button>
                </div>
              `}
            </div>
          </div>
          <div class="detail-sources">
            ${trackSourceDetailMarkup(track)}
          </div>
          <audio id="local-audio" class="local-audio-hidden" preload="auto" data-track-id="${trackId}" data-probe-url="${esc(streamProbeUrl)}" ${playbackUrl ? `src="${esc(playbackUrl)}"` : ''}></audio>
          <div class="waveform-panel detail-mode-section ${currentDetailMode === 'overview' ? '' : 'hidden'}" data-mode-section="overview">
            <canvas class="waveform-canvas" id="waveform-${track.id}"></canvas>
          </div>
          ${isDebugFlavor ? `<div class="chips detail-mode-section ${currentDetailMode === 'overview' ? '' : 'hidden'}" data-mode-section="overview" style="margin-bottom:14px;">
            ${track.analysis_stage ? `<span class="chip subtle">Stage ${esc(track.analysis_stage)}</span>` : ''}
            ${track.spotify_id ? `<span class="chip success">Spotify matched</span>` : `<span class="chip subtle">No Spotify match</span>`}
            <span class="chip ${coverStatusClass}" id="detail-cover-status-chip-overview">Cover ${esc(coverReviewStatus)}</span>
            <span class="chip subtle" id="detail-cover-source-chip-overview">Source ${esc(coverSource || 'none')}</span>
            <span class="chip subtle" id="detail-cover-score-chip-overview">Score ${esc(coverConfidence.toFixed(1))}</span>
            ${track.analysis_error ? `<span class="chip warn">${esc(track.analysis_error)}</span>` : ''}
          </div>` : ''}
          ${isGoogleDriveTrack ? '<div class="scan-preflight subtle">Google Drive track — first play will download to local cache.</div>' : ''}
          <section class="detail-section detail-mode-section ${currentDetailMode === 'match' ? 'hidden' : ''} ${nextCollapsed ? 'collapsed' : ''}" id="next-tracks-section" data-section="next-tracks" data-mode-section="overview">
            <div class="detail-section-head" id="next-tracks-head">
              <h3>Can play next</h3>
              <div class="detail-section-actions">
                <label class="preference-field detail-inline-select">
                  <span>Intent</span>
                  <select id="next-intent-select">
                    <option value="safe" ${nextTracksIntent === 'safe' ? 'selected' : ''}>Safe</option>
                    <option value="up" ${nextTracksIntent === 'up' ? 'selected' : ''}>Energy Up</option>
                    <option value="down" ${nextTracksIntent === 'down' ? 'selected' : ''}>Energy Down</option>
                    <option value="same" ${nextTracksIntent === 'same' ? 'selected' : ''}>Same Vibe</option>
                  </select>
                </label>
                <label class="scan-option compact detail-inline-toggle">
                  <input id="next-include-unknown-artists" type="checkbox" ${includeUnknownArtistsInNextTracks ? 'checked' : ''} />
                  Include Unknown Artist
                </label>
                <span class="detail-page-indicator" id="next-page-indicator">Page ${currentNextPage + 1} / ${nextPageCount}</span>
                <button type="button" class="icon-btn detail-page-btn" id="next-first-btn" ${currentNextPage === 0 ? 'disabled' : ''}>First</button>
                <button type="button" class="icon-btn detail-page-btn" id="next-prev-btn" ${currentNextPage === 0 ? 'disabled' : ''}>Previous</button>
                <button type="button" class="icon-btn detail-page-btn" id="next-next-btn" ${currentNextPage >= nextPageCount - 1 ? 'disabled' : ''}>Next</button>
                <button type="button" class="icon-btn detail-toggle-btn" id="next-tracks-toggle-btn">${nextCollapsed ? 'Expand' : 'Collapse'}</button>
              </div>
            </div>
            <div class="detail-section-body" id="next-tracks-body" ${nextCollapsed ? 'hidden' : ''}>
              <div class="suggestions">
                ${pagedNextTracks.map((item) => `
                  <div class="suggestion" data-track-id="${item.id}">
                    <strong><button type="button" class="nav-link inline" data-nav-kind="artist" data-nav-value="${esc(item.artist ?? 'Unknown Artist')}">${esc(item.artist ?? 'Unknown Artist')}</button> - ${esc(item.title ?? 'Untitled')}</strong><br>
                    <small>${albumNameFor(item) ? `<button type="button" class="nav-link inline subtle" data-nav-kind="album" data-nav-value="${esc(albumNameFor(item))}" data-nav-artist="${esc(item.artist ?? '')}">${esc(albumNameFor(item))}</button> · ` : ''}<span data-raw-bpm="${item.effective_bpm ?? ''}" data-track-id="${item.id}">${displayBpm(item.effective_bpm, item.id as number)} BPM</span> · ${esc(item.effective_key ?? '--')} · ${formatBitrate(item.bitrate)} · ${esc(item.reason ?? '')}</small>
                  </div>
                `).join('') || `<div class="empty">${esc(nextTracksEmptyMessage())}</div>`}
              </div>
            </div>
          </section>
          <div class="artist-nav-panel detail-mode-section ${currentDetailMode === 'match' ? 'hidden' : ''}" data-mode-section="overview">
            <div class="artist-nav-block">
              <h3>Artist Catalog</h3>
              <div class="chips">
                <button type="button" class="chip nav-chip" data-nav-kind="artist" data-nav-value="${esc(track.artist ?? 'Unknown Artist')}">All songs by ${esc(track.artist ?? 'Unknown Artist')}</button>
                ${albums.map((album) => `<button type="button" class="chip nav-chip subtle" data-nav-kind="album" data-nav-value="${esc(album)}" data-nav-artist="${esc(track.artist ?? '')}">${esc(album)}</button>`).join('') || '<span class="chip subtle">No album metadata</span>'}
              </div>
            </div>
            <section class="artist-nav-block detail-section ${artistCollapsed ? 'collapsed' : ''}" id="artist-tracks-section" data-section="artist-tracks">
              <div class="detail-section-head" id="artist-tracks-head">
                <h3>Other Songs By Artist</h3>
                <div class="detail-section-actions">
                  <button type="button" class="icon-btn detail-toggle-btn" id="artist-tracks-toggle-btn">${artistCollapsed ? 'Expand' : 'Collapse'}</button>
                </div>
              </div>
              <div class="detail-section-body" id="artist-tracks-body" ${artistCollapsed ? 'hidden' : ''}>
                <div class="suggestions compact">
                  ${otherTracks.map((item) => `
                    <div class="suggestion" data-track-id="${item.id}">
                      <strong>${esc(item.title ?? 'Untitled')}</strong><br>
                      <small>${albumNameFor(item) ? `<button type="button" class="nav-link inline subtle" data-nav-kind="album" data-nav-value="${esc(albumNameFor(item))}" data-nav-artist="${esc(item.artist ?? '')}">${esc(albumNameFor(item))}</button> · ` : ''}<span data-raw-bpm="${item.effective_bpm ?? ''}" data-track-id="${item.id}">${displayBpm(item.effective_bpm, item.id as number)} BPM</span> · ${esc(item.effective_key ?? '--')} · ${formatBitrate(item.bitrate)}</small>
                    </div>
                  `).join('') || '<div class="empty">No other songs by this artist in the library.</div>'}
                </div>
              </div>
            </section>
          </div>
          <section class="detail-section detail-mode-section ${currentDetailMode === 'match' ? '' : 'hidden'} ${metadataCollapsed ? 'collapsed' : ''}" id="metadata-editor-section" data-section="metadata-editor" data-mode-section="match">
            <div class="detail-section-head" id="metadata-editor-head">
              <h3>Edit Metadata</h3>
              <div class="detail-section-actions">
                <button type="button" class="icon-btn detail-toggle-btn" id="metadata-editor-toggle-btn">${metadataCollapsed ? 'Expand' : 'Collapse'}</button>
              </div>
            </div>
            <div class="detail-section-body metadata-editor" id="metadata-editor-body" ${metadataCollapsed ? 'hidden' : ''}>
              <div class="metadata-grid">
                <label><span>Artist</span><input id="meta-artist" list="artist-suggestions" value="${esc(track.artist ?? '')}" /></label>
                <label><span>Title</span><input id="meta-title" value="${esc(track.title ?? '')}" /></label>
                <label><span>Album</span><input id="meta-album" list="album-suggestions" value="${esc(track.album ?? '')}" /></label>
                <label><span>Key</span><input id="meta-key" value="${esc(track.key ?? track.effective_key ?? '')}" /></label>
                <label class="metadata-wide"><span>Tags</span><input id="meta-tags" value="${esc(trackTags.join(', '))}" placeholder="warmup, vocal, peak-time" /></label>
                <label class="metadata-wide"><span>Notes</span><textarea id="meta-notes" rows="4" placeholder="Anything useful for this track...">${esc(String(track.track_notes ?? ''))}</textarea></label>
                <label class="metadata-toggle"><input id="meta-ignored" type="checkbox" ${track.ignored ? 'checked' : ''} /><span>Ignored</span></label>
              </div>
              <div class="buttons">
                <button class="btn" id="save-metadata-btn" type="button">Save Metadata</button>
              </div>
            </div>
          </section>
          <section class="detail-section detail-mode-section ${currentDetailMode === 'match' ? '' : 'hidden'} ${coverCollapsed ? 'collapsed' : ''}" id="cover-match-section" data-section="cover-match" data-mode-section="match">
            <div class="detail-section-head" id="cover-match-head">
              <h3>Cover Match</h3>
              <div class="detail-section-actions">
                <button type="button" class="icon-btn detail-toggle-btn" id="cover-match-toggle-btn">${coverCollapsed ? 'Expand' : 'Collapse'}</button>
              </div>
            </div>
            <div class="detail-section-body metadata-editor cover-review-panel" id="cover-match-body" ${coverCollapsed ? 'hidden' : ''}>
              <div class="scan-summary">
                <div class="scan-summary-item"><span>Source</span><strong id="detail-cover-match-source">${esc(coverSource || 'none')}</strong></div>
                <div class="scan-summary-item"><span>Confidence</span><strong id="detail-cover-match-confidence">${esc(coverConfidence.toFixed(1))}</strong></div>
                <div class="scan-summary-item"><span>Status</span><strong id="detail-cover-match-status">${esc(coverReviewStatus)}</strong></div>
                <div class="scan-summary-item"><span>Embedded</span><strong id="detail-cover-match-embedded">${track.embedded_album_art ? 'yes' : 'no'}</strong></div>
              </div>
              <div class="chips">
                ${track.album_art_url ? '<button class="btn" id="approve-cover-btn" type="button">Approve Cover</button>' : ''}
                <button class="btn" id="upload-cover-btn" type="button">Upload Image</button>
                <button class="btn" id="paste-cover-btn" type="button">Paste Image</button>
                <input id="upload-cover-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
                <button class="btn" id="mark-cover-review-btn" type="button">Needs Review</button>
                ${artworkCandidates.length ? '<button class="btn" id="choose-artwork-btn" type="button">Choose Album Image</button>' : ''}
              </div>
              ${artworkCandidates.length ? `<div class="scan-preflight">${artworkCandidates.length} alternate album image${artworkCandidates.length === 1 ? '' : 's'} available.</div>` : ''}
              ${coverReviewNotes ? `<div class="scan-preflight" id="detail-cover-match-notes">${esc(coverReviewNotes)}</div>` : ''}
            </div>
          </section>
        </div>
      `;

      // Keep the element that is already playing this track instead of the
      // fresh one from the markup. Moving it back into the document in the same
      // task means it never pauses, so selecting a track (which starts playback
      // before the detail pane renders) no longer hands off between two
      // elements, which was heard as a small skip.
      const freshAudioEl = detailEl.querySelector<HTMLAudioElement>('#local-audio');
      const reusedAudio = Boolean(previousAudioEl && previousAudioMatches && freshAudioEl && freshAudioEl !== previousAudioEl);
      if (reusedAudio && previousAudioEl && freshAudioEl) {
        previousAudioEl.dataset.probeUrl = freshAudioEl.dataset.probeUrl ?? previousAudioEl.dataset.probeUrl ?? '';
        freshAudioEl.replaceWith(previousAudioEl);
      }
      const scopedAudioEl = document.getElementById('local-audio') as HTMLAudioElement | null;
      if (scopedAudioEl) beginAudioListenerScope(scopedAudioEl);

      attachBpmEdit(trackId);
      bindLibraryNavLinks(detailEl);

      const applyDetailMode = () => {
        const mode = detailMode(trackId);
        detailEl.querySelectorAll<HTMLElement>('[data-mode-section]').forEach((section) => {
          section.classList.toggle('hidden', section.dataset.modeSection !== mode);
        });
        detailEl.querySelectorAll<HTMLElement>('.detail-mode-tab[data-detail-mode]').forEach((button) => {
          button.classList.toggle('active', button.dataset.detailMode === mode);
        });
      };
      detailEl.querySelectorAll<HTMLElement>('.detail-mode-tab[data-detail-mode]').forEach((button) => {
        button.addEventListener('click', () => {
          setDetailMode(trackId, (button.dataset.detailMode as 'overview' | 'match') ?? 'overview');
          applyDetailMode();
        });
      });
      applyDetailMode();

      document.getElementById(`bpm-mult-${trackId}`)?.querySelectorAll('button[data-mult]').forEach((btn) => {
        btn.addEventListener('click', () => {
          trackMultipliers[trackId] = parseFloat((btn as HTMLButtonElement).dataset.mult!);
          applyMultToDetail(trackId);
          renderList(tracks);
        });
      });

      // "Add to playlist" button
      const addToSetBtn = document.getElementById('add-to-set-btn');
      const setSelect = document.getElementById('set-select') as HTMLSelectElement | null;
      const createNewSetBtn = document.getElementById('create-new-set-btn');
      if (addToSetBtn && setSelect) {
        addToSetBtn.addEventListener('click', async () => {
          const setId = parseInt(setSelect.value, 10);
          if (!setId) return;
          try {
            await addTrackToPlaylist(Number(track.id), setId);
            addToSetBtn.textContent = '✓ Added';
            showToast('Track added to playlist.', 'success');
            if (currentPanel === 'sets') {
              await renderSetsPanel();
            }
            setTimeout(() => { addToSetBtn.textContent = '+ Add to playlist'; }, 1500);
          } catch (error) {
            showToast(error instanceof Error ? error.message : 'Could not add track to playlist.', 'error');
          }
        });
      }
      createNewSetBtn?.addEventListener('click', () => {
        openCreatePlaylistModal(Number(track.id), String(track.album ?? track.artist ?? 'New playlist').trim() || 'New playlist');
      });
      document.getElementById('delete-track-btn')?.addEventListener('click', () => {
        openDeleteTracksModal([Number(track.id)], 'single');
      });
      // Suggestion clicks
      detailEl.querySelectorAll('.suggestion[data-track-id]').forEach((card) => {
        card.addEventListener('click', () => selectTrack((card as HTMLElement).dataset.trackId!, true));
      });
      document.getElementById('next-include-unknown-artists')?.addEventListener('change', (event) => {
        includeUnknownArtistsInNextTracks = (event.currentTarget as HTMLInputElement).checked;
        nextTracksPageByTrackId[trackId] = 0;
        renderNextTracksSection(trackId);
      });
      document.getElementById('next-intent-select')?.addEventListener('change', async (event) => {
        nextTracksIntent = (((event.currentTarget as HTMLSelectElement).value) === 'up'
          || ((event.currentTarget as HTMLSelectElement).value) === 'down'
          || ((event.currentTarget as HTMLSelectElement).value) === 'same'
          ? (event.currentTarget as HTMLSelectElement).value
          : 'safe') as 'safe' | 'up' | 'down' | 'same';
        nextTracksPageByTrackId[trackId] = 0;
        try {
          const response = await fetch(`/api/tracks/${trackId}?intent=${encodeURIComponent(nextTracksIntent)}`);
          if (!response.ok) throw new Error(`Could not refresh recommendations (${response.status})`);
          const refreshed = await response.json();
          nextTracksByTrackId[trackId] = Array.isArray(refreshed.next_tracks) ? refreshed.next_tracks as Record<string, unknown>[] : [];
          renderNextTracksSection(trackId);
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Could not refresh recommendations.', 'error');
        }
      });
      const applyArtistTracksState = () => {
        const section = document.getElementById('artist-tracks-section');
        const body = document.getElementById('artist-tracks-body');
        const toggleBtn = document.getElementById('artist-tracks-toggle-btn') as HTMLButtonElement | null;
        if (!section || !body || !toggleBtn) return;
        const collapsed = isDetailSectionCollapsed(trackId, 'artist-tracks');
        section.classList.toggle('collapsed', collapsed);
        body.hidden = collapsed;
        toggleBtn.textContent = collapsed ? 'Expand' : 'Collapse';
      };
      const toggleDetailSection = (section: 'next-tracks' | 'artist-tracks') => {
        setDetailSectionCollapsed(trackId, section, !isDetailSectionCollapsed(trackId, section));
        if (section === 'next-tracks') renderNextTracksSection(trackId);
        else applyArtistTracksState();
      };
      const applySimpleSectionState = (section: 'metadata-editor' | 'cover-match') => {
        const sectionEl = document.getElementById(`${section}-section`);
        const body = document.getElementById(`${section}-body`);
        const toggleBtn = document.getElementById(`${section}-toggle-btn`) as HTMLButtonElement | null;
        if (!sectionEl || !body || !toggleBtn) return;
        const collapsed = isDetailSectionCollapsed(trackId, section);
        sectionEl.classList.toggle('collapsed', collapsed);
        body.hidden = collapsed;
        toggleBtn.textContent = collapsed ? 'Expand' : 'Collapse';
      };
      const toggleSimpleSection = (section: 'metadata-editor' | 'cover-match') => {
        setDetailSectionCollapsed(trackId, section, !isDetailSectionCollapsed(trackId, section));
        applySimpleSectionState(section);
      };
      document.getElementById('next-first-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        nextTracksPageByTrackId[trackId] = 0;
        renderNextTracksSection(trackId);
      });
      document.getElementById('next-prev-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        nextTracksPageByTrackId[trackId] = Math.max(0, (nextTracksPageByTrackId[trackId] ?? 0) - 1);
        renderNextTracksSection(trackId);
      });
      document.getElementById('next-next-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        const pageCount = Math.max(1, Math.ceil(filteredNextTracksFor(trackId).length / nextPageSize));
        nextTracksPageByTrackId[trackId] = Math.min(pageCount - 1, (nextTracksPageByTrackId[trackId] ?? 0) + 1);
        renderNextTracksSection(trackId);
      });
      document.getElementById('next-tracks-toggle-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleDetailSection('next-tracks');
      });
      document.getElementById('artist-tracks-toggle-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleDetailSection('artist-tracks');
      });
      document.getElementById('next-tracks-head')?.addEventListener('click', (event) => {
        if ((event.target as HTMLElement).closest('.detail-page-btn')) return;
        toggleDetailSection('next-tracks');
      });
      document.getElementById('artist-tracks-head')?.addEventListener('click', () => {
        toggleDetailSection('artist-tracks');
      });
      renderNextTracksSection(trackId);
      applyArtistTracksState();
      document.getElementById('metadata-editor-toggle-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleSimpleSection('metadata-editor');
      });
      document.getElementById('cover-match-toggle-btn')?.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleSimpleSection('cover-match');
      });
      document.getElementById('metadata-editor-head')?.addEventListener('click', () => {
        toggleSimpleSection('metadata-editor');
      });
      document.getElementById('cover-match-head')?.addEventListener('click', () => {
        toggleSimpleSection('cover-match');
      });
      applySimpleSectionState('metadata-editor');
      applySimpleSectionState('cover-match');

      // Audio player
      const playBtn = document.getElementById('play-btn') as HTMLButtonElement | null;
      const reanalyzeBpmBtn = document.getElementById('reanalyze-bpm-btn') as HTMLButtonElement | null;
      const reanalyzeArtBtn = document.getElementById('reanalyze-art-btn') as HTMLButtonElement | null;
      const localAudio = document.getElementById('local-audio') as HTMLAudioElement | null;
      const resumeKey = `dj-assist-resume-${track.id}`;
      let lastResumeStateWriteAt = 0;

      const loadResumeState = () => {
        try { return JSON.parse(sessionStorage.getItem(resumeKey) || 'null') || {}; } catch { return {}; }
      };
      const saveResumeState = (force = false) => {
        if (!localAudio) return;
        const now = performance.now();
        if (!force && now - lastResumeStateWriteAt < 750) return;
        lastResumeStateWriteAt = now;
        try { sessionStorage.setItem(resumeKey, JSON.stringify({ time: localAudio.currentTime, paused: localAudio.paused })); } catch { /* ignore */ }
      };

      if (playBtn && localAudio) {
        nowPlayingTrackId = trackId;
        localAudio.muted = audioMuted;
        updateNowPlayingBar(localAudio);
        // A reused element is already at the right position.
        const resumeState = reusedAudio ? {} : loadResumeState();
        let resumeApplied = false;
        localAudio.addEventListener('loadedmetadata', () => {
          if (!resumeApplied && resumeState.time > 0) {
            localAudio.currentTime = Math.min(resumeState.time, (localAudio.duration || 0) - 0.25);
            resumeApplied = true;
            if (!resumeState.paused) localAudio.play().catch(() => {});
          }
          localAudio.muted = audioMuted;
          updateNowPlayingBar(localAudio);
        });
        // The replaced element is already detached by the pane swap but keeps
        // sounding while it plays; stop it the moment this element actually
        // becomes audible so the hand-off has neither a gap nor an overlap.
        localAudio.addEventListener('playing', () => {
          if (previousAudioMatches && previousAudioEl && previousAudioEl !== localAudio && !previousAudioEl.paused) {
            try { previousAudioEl.pause(); } catch { /* best-effort */ }
          }
        }, { once: true });
        localAudio.addEventListener('timeupdate', () => {
          saveResumeState();
          updateNowPlayingBar(localAudio);
        });
        localAudio.addEventListener('canplay', () => {
          localAudio.muted = audioMuted;
          updateNowPlayingBar(localAudio);
        });
        localAudio.addEventListener('waiting', () => {
          logPlaybackDebug(`Playback buffer waiting for track ${trackId}`, 'warning', {
            category: 'playback',
            trackId,
            currentTime: Number(localAudio.currentTime ?? 0),
            readyState: Number(localAudio.readyState ?? 0),
            networkState: Number(localAudio.networkState ?? 0),
            src: String(localAudio.currentSrc ?? localAudio.src ?? ''),
            probeUrl: String(localAudio.dataset.probeUrl ?? ''),
          });
        });
        localAudio.addEventListener('stalled', () => {
          logPlaybackDebug(`Playback stalled for track ${trackId}`, 'warning', {
            category: 'playback',
            trackId,
            currentTime: Number(localAudio.currentTime ?? 0),
            readyState: Number(localAudio.readyState ?? 0),
            networkState: Number(localAudio.networkState ?? 0),
            src: String(localAudio.currentSrc ?? localAudio.src ?? ''),
            probeUrl: String(localAudio.dataset.probeUrl ?? ''),
          });
        });
        localAudio.addEventListener('error', () => {
          const mediaError = localAudio.error;
          const code = mediaError?.code;
          const label =
            code === MediaError.MEDIA_ERR_ABORTED ? 'Playback aborted' :
            code === MediaError.MEDIA_ERR_NETWORK ? 'Audio network error' :
            code === MediaError.MEDIA_ERR_DECODE ? 'Audio decode error' :
            code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED ? 'Audio format not supported' :
            'Audio failed to load';
          showToast(label, 'error');
          updateNowPlayingBar(localAudio);

          const errorCodeName =
            code === MediaError.MEDIA_ERR_ABORTED ? 'MEDIA_ERR_ABORTED' :
            code === MediaError.MEDIA_ERR_NETWORK ? 'MEDIA_ERR_NETWORK' :
            code === MediaError.MEDIA_ERR_DECODE ? 'MEDIA_ERR_DECODE' :
            code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED ? 'MEDIA_ERR_SRC_NOT_SUPPORTED' :
            `unknown(${code})`;

          logPlaybackDebug(`Audio error for track ${trackId}: ${label}`, 'error', {
            category: 'playback',
            trackId,
            errorCode: code,
            errorCodeName,
            errorMessage: mediaError?.message ?? null,
            src: localAudio.src,
            networkState: localAudio.networkState,
            readyState: localAudio.readyState,
            currentSrc: localAudio.currentSrc,
          });

          if (isGoogleDriveTrack) {
            logPlaybackDebug(`Audio probe skipped for Google Drive track ${trackId}: no local playback file yet.`, 'warning', {
              category: 'playback',
              trackId,
              path: trackPath,
            });
            return;
          }

          const probeUrl = localAudio.dataset.probeUrl || streamProbeUrl;
          logPlaybackDebug(`Audio probe requested for track ${trackId}`, 'info', {
            category: 'playback',
            trackId,
            probeUrl,
            src: String(localAudio.currentSrc ?? localAudio.src ?? ''),
            readyState: Number(localAudio.readyState ?? 0),
            networkState: Number(localAudio.networkState ?? 0),
          });
          fetch(probeUrl, { headers: { Range: 'bytes=0-0' } })
            .then(async (response) => {
              logPlaybackDebug(`Audio probe response for track ${trackId}`, 'info', {
                category: 'playback',
                trackId,
                probeUrl,
                status: response.status,
                contentType: response.headers.get('content-type'),
                contentRange: response.headers.get('content-range'),
                acceptRanges: response.headers.get('accept-ranges'),
              });
              if (response.status !== 404) return;
              const payload = await response.json().catch(() => ({}));
              if (String((payload as Record<string, unknown>).error ?? '') !== 'file missing') return;
              await pruneMissingTracks([trackId]);
            })
            .catch((probeErr) => {
              logPlaybackDebug(`Audio probe fetch failed for track ${trackId}: ${probeErr instanceof Error ? probeErr.message : String(probeErr)}`, 'error', {
                category: 'playback',
                trackId,
                probeUrl,
              });
            });
        });
        playBtn.addEventListener('click', async () => {
          try {
            if (localAudio.paused) {
              await localAudio.play();
            } else {
              localAudio.pause();
            }
          } catch (error) {
            showToast(error instanceof Error ? error.message : 'Playback failed', 'error');
          }
        });
        const setPlaying = (playing: boolean) => {
          playBtn.classList.toggle('playing', playing);
          playBtn.innerHTML = playing ? '<span class="btn-icon">❚❚</span> Pause' : '<span class="btn-icon">▶</span> Play';
        };
        localAudio.addEventListener('play', () => { setPlaying(true); saveResumeState(true); updateNowPlayingBar(localAudio); });
        localAudio.addEventListener('pause', () => { setPlaying(false); saveResumeState(true); updateNowPlayingBar(localAudio); });
        localAudio.addEventListener('ended', () => {
          setPlaying(false);
          try { sessionStorage.removeItem(resumeKey); } catch { /* ignore */ }
          updateNowPlayingBar(localAudio);
          selectRelativeTrack(1);
        });
        // Sync global button to current state (e.g. resumed track)
        setPlaying(!localAudio.paused);
        updateNowPlayingBar(localAudio);
      }
      muteBtn?.addEventListener('click', () => {
        toggleCurrentAudioMute();
      });
      syncMuteButton(localAudio);
      if (localAudio) {
        void drawWaveform(trackId, playbackUrl ?? '', [], localAudio);
      }
      reanalyzeBpmBtn?.addEventListener('click', async () => {
        const previousLabel = reanalyzeBpmBtn.textContent ?? 'Reanalyze BPM';
        reanalyzeBpmBtn.disabled = true;
        reanalyzeBpmBtn.textContent = 'Analyzing…';
        appendScanLog(`Reanalyze BPM started for track ${trackId}: ${track.artist ?? 'Unknown Artist'} - ${track.title ?? 'Untitled'}`, 'info', {
          category: 'reanalyze-bpm',
          trackId,
          artist: String(track.artist ?? ''),
          title: String(track.title ?? ''),
          path: String(track.path ?? ''),
        });
        if (isGoogleDriveTrack) {
          appendScanLog(`Google Drive track ${trackId}: downloading a local cache copy before BPM analysis.`, 'info', {
            category: 'reanalyze-bpm',
            trackId,
            path: String(track.path ?? ''),
          });
        }
        try {
          const response = await fetch(`/api/tracks/${trackId}/reanalyze-bpm`, { method: 'POST' });
          const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
          const debugInfo = payload.debug && typeof payload.debug === 'object' ? payload.debug as Record<string, unknown> : undefined;
          const googleDriveDownload = debugInfo?.googleDriveDownload && typeof debugInfo.googleDriveDownload === 'object'
            ? debugInfo.googleDriveDownload as Record<string, unknown>
            : undefined;
          appendSpotifyDebugLog('Reanalyze BPM', debugInfo, { trackId, category: 'reanalyze-bpm' });
          appendSpotifyStderrLog('Reanalyze BPM', debugInfo?.stderr, { trackId, category: 'reanalyze-bpm' });
          if (googleDriveDownload) {
            appendScanLog(
              `Google Drive cache ready for track ${trackId}: ${String(googleDriveDownload.name ?? 'file')} (${googleDriveDownload.cached ? 'cached copy reused' : 'downloaded now'}).`,
              'info',
              { category: 'reanalyze-bpm', trackId, googleDriveDownload },
            );
          }
          if (!response.ok) {
            const stderr = String(debugInfo?.stderr ?? '').trim();
            const stdout = String(debugInfo?.stdout ?? '').trim();
            appendScanLog(`Reanalyze BPM failed for track ${trackId}: ${String(payload.error ?? 'BPM reanalysis failed.')}`, 'error', {
              category: 'reanalyze-bpm',
              trackId,
              debug: debugInfo,
            });
            if (stderr) appendScanLog(`Reanalyze BPM stderr for track ${trackId}: ${stderr.slice(0, 1200)}`, 'error', { category: 'reanalyze-bpm', trackId });
            if (stdout) appendScanLog(`Reanalyze BPM stdout for track ${trackId}: ${stdout.slice(0, 1200)}`, 'info', { category: 'reanalyze-bpm', trackId });
            showToast(String(payload.error ?? 'BPM reanalysis failed.'), 'error');
            return;
          }
          const refreshed = payload.track && typeof payload.track === 'object'
            ? payload.track as Record<string, unknown>
            : null;
          if (refreshed) {
            const index = tracks.findIndex((item) => Number(item.id) === trackId);
            if (index !== -1) tracks[index] = { ...tracks[index], ...refreshed };
            renderList(tracks);
            if (selectedDetailTrackId === trackId || activeTrackId === trackId) {
              updateRenderedTrackDetail(refreshed);
              updateNowPlayingBar(document.getElementById('local-audio') as HTMLAudioElement | null);
            }
          }
          appendScanLog(`Reanalyze BPM finished for track ${trackId}`, 'success', {
            category: 'reanalyze-bpm',
            trackId,
            bpm: Number(refreshed?.effective_bpm ?? refreshed?.bpm ?? 0),
            bpmConfidence: Number(refreshed?.bpm_confidence ?? 0),
            albumArtSource: String(refreshed?.album_art_source ?? ''),
            albumArtUrl: String(refreshed?.album_art_url ?? ''),
            debug: debugInfo,
          });
          const bpmValue = Number(refreshed?.effective_bpm ?? refreshed?.bpm ?? 0);
          const bpmConfidence = Number(refreshed?.bpm_confidence ?? 0);
          const confidenceLabel = bpmConfidence > 0 ? analyzerConfidenceLabel(bpmConfidence) : '';
          showToast(
            bpmValue > 0
              ? `${confidenceLabel === 'Low' ? 'Low-confidence result: ' : ''}BPM updated to ${Math.round(bpmValue)}.${confidenceLabel === 'Low' ? ' Verify with Tap BPM if needed.' : ''}`
              : 'No BPM could be detected for this file.',
            bpmValue > 0 ? (confidenceLabel === 'Low' ? 'warning' : 'success') : 'warning',
          );
        } catch (error) {
          appendScanLog(`Reanalyze BPM failed for track ${trackId}: ${error instanceof Error ? error.message : 'BPM reanalysis failed.'}`, 'error', {
            category: 'reanalyze-bpm',
            trackId,
          });
          showToast(error instanceof Error ? error.message : 'BPM reanalysis failed.', 'error');
        } finally {
          reanalyzeBpmBtn.disabled = false;
          reanalyzeBpmBtn.textContent = previousLabel;
        }
      });
      reanalyzeArtBtn?.addEventListener('click', async () => {
        const previousLabel = reanalyzeArtBtn.textContent ?? 'Reanalyze Art';
        reanalyzeArtBtn.disabled = true;
        reanalyzeArtBtn.textContent = 'Analyzing…';
        try {
          const { payload, refreshed } = await reanalyzeArtForTrack(trackId, { force: false, reloadDetail: false });
          showToast(
            String(payload.message ?? (refreshed?.album_art_url ? 'Artwork updated.' : 'No art found.')),
            refreshed?.album_art_url ? 'success' : 'warning',
          );
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Artwork analysis failed.', 'error');
        } finally {
          reanalyzeArtBtn.disabled = false;
          reanalyzeArtBtn.textContent = previousLabel;
        }
      });
      document.getElementById('approve-cover-btn')?.addEventListener('click', async () => {
        await saveTrackMetadata(trackId, {
          album_art_review_status: 'approved',
          album_art_review_notes: 'manual approval from track detail',
        });
      });
      document.getElementById('choose-artwork-btn')?.addEventListener('click', () => {
        openArtworkCandidatesModal();
      });
      const uploadCoverBtn = document.getElementById('upload-cover-btn') as HTMLButtonElement | null;
      const uploadCoverInput = document.getElementById('upload-cover-input') as HTMLInputElement | null;
      uploadCoverBtn?.addEventListener('click', () => {
        uploadCoverInput?.click();
      });
      if (uploadCoverBtn && uploadCoverInput) {
        uploadCoverInput.addEventListener('change', async () => {
          const file = uploadCoverInput.files?.[0];
          uploadCoverInput.value = '';
          if (!file) return;
          uploadCoverBtn.disabled = true;
          try {
            const dataUrl = await readFileAsDataUrl(file);
            await saveManualCoverArt(trackId, dataUrl, 'manual_upload');
            showToast('Cover image uploaded.', 'success');
          } catch (error) {
            showToast(error instanceof Error ? error.message : 'Could not upload cover image.', 'error');
          } finally {
            uploadCoverBtn.disabled = false;
          }
        });
      }
      const pasteCoverBtn = document.getElementById('paste-cover-btn') as HTMLButtonElement | null;
      pasteCoverBtn?.addEventListener('click', async () => {
        pasteCoverBtn.disabled = true;
        try {
          const clipboard = navigator.clipboard as Clipboard & { read?: () => Promise<ClipboardItem[]> };
          if (!clipboard?.read) throw new Error('Clipboard image paste is not supported here.');
          const items = await clipboard.read();
          let imageFile: File | null = null;
          for (const item of items) {
            const imageType = item.types.find((type) => type.startsWith('image/'));
            if (!imageType) continue;
            const blob = await item.getType(imageType);
            imageFile = new File([blob], `clipboard.${imageType.split('/')[1] || 'png'}`, { type: imageType });
            break;
          }
          if (!imageFile) throw new Error('Clipboard does not contain an image.');
          const dataUrl = await readFileAsDataUrl(imageFile);
          await saveManualCoverArt(trackId, dataUrl, 'manual_paste');
          showToast('Cover image pasted from clipboard.', 'success');
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Could not paste cover image.', 'error');
        } finally {
          pasteCoverBtn.disabled = false;
        }
      });
      document.getElementById('mark-cover-review-btn')?.addEventListener('click', async () => {
        await saveTrackMetadata(trackId, {
          album_art_review_status: 'needs_review',
          album_art_review_notes: 'marked for manual review from track detail',
        });
      });

      document.getElementById('save-metadata-btn')?.addEventListener('click', async () => {
        const artistInput = document.getElementById('meta-artist') as HTMLInputElement;
        const titleInput = document.getElementById('meta-title') as HTMLInputElement;
        const albumInput = document.getElementById('meta-album') as HTMLInputElement;
        const keyInput = document.getElementById('meta-key') as HTMLInputElement;
        const tagsInput = document.getElementById('meta-tags') as HTMLInputElement;
        const notesInput = document.getElementById('meta-notes') as HTMLTextAreaElement;
        const ignoredInput = document.getElementById('meta-ignored') as HTMLInputElement;
        await saveTrackMetadata(trackId, {
          artist: artistInput.value.trim(),
          title: titleInput.value.trim(),
          album: albumInput.value.trim(),
          key: keyInput.value.trim(),
          custom_tags: tagsInput.value.split(',').map((tag) => tag.trim()).filter(Boolean),
          track_notes: notesInput.value.trim(),
          ignored: ignoredInput.checked,
        });
      });

      if (track.album_art_url) {
        const openArtwork = () => openArtworkModalForTrack(track);
        document.getElementById('detail-hero-cover')?.addEventListener('click', openArtwork);
      }
      document.getElementById('open-tunebat-btn')?.addEventListener('click', async () => {
        const opened = await adapter.openExternal(tunebatUrl);
        if (!opened) showToast('Could not open Tunebat.', 'error');
      });
      document.getElementById('open-youtube-btn')?.addEventListener('click', async () => {
        const youtubeUrl = String(track.youtube_url ?? '').trim();
        if (!youtubeUrl) return;
        const opened = await adapter.openExternal(youtubeUrl);
        if (!opened) showToast('Could not open YouTube.', 'error');
      });
      document.getElementById('prefer-local-source-btn')?.addEventListener('click', async () => {
        await saveTrackMetadata(trackId, { source_preference: 'local' });
        showToast('Track now prefers the local source.', 'success');
      });
      document.getElementById('prefer-drive-source-btn')?.addEventListener('click', async () => {
        await saveTrackMetadata(trackId, { source_preference: 'google_drive' });
        showToast('Track now prefers the Google Drive source.', 'success');
      });
      document.getElementById('clear-source-preference-btn')?.addEventListener('click', async () => {
        await saveTrackMetadata(trackId, { source_preference: null });
        showToast('Track source preference cleared.', 'success');
      });
    }

    // ── Sets panel ────────────────────────────────────────────────────────────
    async function loadSets() {
      const res = await fetch('/api/sets', { cache: 'no-store' });
      const data = await res.json();
      sets = data.sets ?? [];
      setsLoaded = true;
    }

    async function renderSetsPanel() {
      await loadSets();

      const newSetForm = `
        <div class="new-set-form">
          <input id="new-set-name" placeholder="New playlist name…" />
          <button class="btn" id="create-set-btn" type="button">Create</button>
        </div>
      `;
      if (!sets.length) {
        setsPanel.innerHTML = newSetForm + '<div class="empty">No playlists yet.</div>';
        attachNewSetForm();
        return;
      }

      setsPanel.innerHTML = newSetForm + sets.map((s) => `
        <div class="set-item" data-set-id="${s.id}">
          <div class="set-item-head" data-set-id="${s.id}" style="cursor:pointer;">
            <div>
              <strong>${esc(s.name)}</strong>
              <div class="set-item-meta">${s.track_count} tracks · ${formatDuration(s.total_duration)}</div>
            </div>
            <div class="set-item-actions">
              <button class="icon-btn danger delete-set-btn" data-set-id="${s.id}" title="Delete">✕</button>
            </div>
          </div>
          <div class="set-tracks-list" id="set-tracks-${s.id}" style="display:none;"></div>
        </div>
      `).join('');

      attachNewSetForm();

      setsPanel.querySelectorAll('.set-item-head[data-set-id]').forEach((head) => {
        head.addEventListener('click', async (e) => {
          if ((e.target as HTMLElement).closest('.delete-set-btn')) return;
          const setId = parseInt((head as HTMLElement).dataset.setId!, 10);
          const suppressUntil = playlistHeaderClickSuppressionUntil.get(setId) ?? 0;
          if (Date.now() < suppressUntil) {
            appendScanLog(`Playlist header click ignored after drop: set=${setId}`, 'info', {
              category: 'playlist-open',
              setId,
              source: 'header-click',
              action: 'suppressed-after-drop',
              suppressUntil,
            });
            return;
          }
          const tracksDiv = document.getElementById(`set-tracks-${setId}`)!;
          if (tracksDiv.style.display !== 'none') {
            appendScanLog(`Playlist collapsed: set=${setId}`, 'info', {
              category: 'playlist-open',
              setId,
              source: 'header-click',
              action: 'collapse',
            });
            tracksDiv.style.display = 'none';
            if (activeSetId === setId) activeSetId = null;
            return;
          }
          void openSetPlaylist(setId, { source: 'header-click' });
        });
      });

      function updateSetHeaderMeta(setId: number, trackCount: number, totalDuration: number) {
        const setItem = setsPanel.querySelector<HTMLElement>(`.set-item[data-set-id="${setId}"]`);
        const metaEl = setItem?.querySelector<HTMLElement>('.set-item-meta');
        if (!metaEl) return;
        metaEl.textContent = `${trackCount} tracks · ${formatDuration(totalDuration)}`;
      }

      function bindSetDropZone(root: HTMLElement, setId: number) {
        const existingBinding = playlistDropBindings.get(root);
        if (existingBinding === setId) return;
        playlistDropBindings.set(root, setId);

        const addTrackToSet = async (trackId: number) => {
          const pendingKey = `${setId}:${trackId}`;
          if (playlistPendingAdds.has(pendingKey)) {
            console.info('[playlist-drop] add skipped duplicate request', { setId, trackId, activeSetId });
            return false;
          }
          playlistPendingAdds.add(pendingKey);
          appendScanLog(`Playlist add requested: set=${setId} track=${trackId} source=drag-drop`, 'info', {
            category: 'playlist-add',
            setId,
            trackId,
            source: 'drag-drop',
          });
          try {
            playlistHeaderClickSuppressionUntil.set(setId, Date.now() + 1200);
            console.info('[playlist-drop] add requested', { setId, trackId, source: 'drag-drop', activeSetId, rootId: root.dataset.setId ?? '' });
            const response = await fetch(`/api/sets/${setId}/tracks`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ track_id: trackId }),
            });
            console.info('[playlist-drop] add response', { setId, trackId, status: response.status, ok: response.ok });
            if (!response.ok) {
              const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
              appendScanLog(`Playlist add failed: set=${setId} track=${trackId} status=${response.status} error=${String(payload.error ?? 'unknown')}`, 'error', {
                category: 'playlist-add',
                setId,
                trackId,
                status: response.status,
                payload,
                source: 'drag-drop',
              });
              showToast(String(payload.error ?? 'Could not add track to playlist.'), 'error');
              return false;
            }
            appendScanLog(`Playlist add succeeded: set=${setId} track=${trackId} source=drag-drop`, 'success', {
              category: 'playlist-add',
              setId,
              trackId,
              source: 'drag-drop',
            });
            showToast('Track added to playlist.', 'success');
            await openSetPlaylist(setId, { source: 'drag-drop', keepExpanded: true });
            return true;
          } finally {
            playlistPendingAdds.delete(pendingKey);
          }
        };

        const isReorderDrag = (event: Event) => Boolean((event as DragEvent).dataTransfer?.types.includes('text/set-entry'));
        root.addEventListener('dragover', (event) => {
          if (isReorderDrag(event)) {
            // Reordering inside the playlist: allow the drop, no "add" highlight.
            event.preventDefault();
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          root.classList.add('drag-over');
          console.info('[playlist-drop] dragover', { setId, target: root.className, activeSetId });
        });
        root.addEventListener('dragleave', () => {
          root.classList.remove('drag-over');
        });
        root.addEventListener('drop', async (event) => {
          event.preventDefault();
          event.stopPropagation();
          root.classList.remove('drag-over');
          if (isReorderDrag(event)) return;
          const trackId = Number((event as DragEvent).dataTransfer?.getData('text/track-id') ?? 0);
          appendScanLog(`Playlist drop received: set=${setId} track=${trackId || 'missing'} target=${String(root.dataset.setId ?? '')}`, trackId ? 'info' : 'warning', {
            category: 'playlist-drop',
            setId,
            trackId: trackId || null,
            target: String(root.dataset.setId ?? ''),
            source: 'playlist-card',
          });
          console.info('[playlist-drop] drop received', { setId, trackId, target: root.className, activeSetId, minimized: root.querySelector<HTMLElement>(`.set-tracks-list[data-set-id="${setId}"]`)?.style.display === 'none' });
          if (!trackId) return;
          await addTrackToSet(trackId);
        });
        root.addEventListener('click', (event) => {
          const suppressUntil = playlistHeaderClickSuppressionUntil.get(setId) ?? 0;
          if (Date.now() >= suppressUntil) return;
          event.preventDefault();
          event.stopPropagation();
          appendScanLog(`Playlist click suppressed after drop: set=${setId}`, 'info', {
            category: 'playlist-open',
            setId,
            source: 'card-click',
            action: 'suppressed-after-drop',
            suppressUntil,
          });
          console.info('[playlist-open] click suppressed after drop', { setId, suppressUntil, activeSetId });
        }, true);
      }

      async function reorderSet(setId: number, order: string[], previous: string[] | null, focusEntryId?: string) {
        const response = await fetch(`/api/sets/${setId}/tracks`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
          showToast(String(payload.error ?? 'Could not reorder the playlist.'), 'error');
          await openSetPlaylist(setId, { source: 'reorder-failed', keepExpanded: true });
          return false;
        }
        if (previous) setReorderUndo.set(setId, previous);
        await openSetPlaylist(setId, { source: 'reorder', keepExpanded: true, focusEntryId });
        return true;
      }

      async function insertTrackIntoSet(setId: number, trackId: number, position: number, message?: string) {
        const response = await fetch(`/api/sets/${setId}/tracks`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ track_id: trackId, position }),
        });
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        if (!response.ok) {
          showToast(String(payload.error ?? 'Could not add track to playlist.'), 'error');
          return;
        }
        setReorderUndo.delete(setId);
        showToast(message ?? 'Track added to playlist.', 'success');
        await openSetPlaylist(setId, { source: 'insert', keepExpanded: true, focusEntryId: String(payload.client_entry_id ?? '') || undefined });
      }

      async function openSetPlaylist(
        setId: number,
        options: { source?: string; keepExpanded?: boolean; focusEntryId?: string } = {},
      ) {
        const setItem = setsPanel.querySelector<HTMLElement>(`.set-item[data-set-id="${setId}"]`);
        const tracksDiv = document.getElementById(`set-tracks-${setId}`) as HTMLElement | null;
        if (!setItem || !tracksDiv) return false;
        const source = options.source ?? 'ui';
        appendScanLog(`Opening playlist ${setId} from ${source}`, 'info', {
          category: 'playlist-open',
          setId,
          source,
          keepExpanded: Boolean(options.keepExpanded),
        });
        console.info('[playlist-open] opening', { setId, source, keepExpanded: Boolean(options.keepExpanded), activeSetId });
        const response = await fetch(`/api/sets/${setId}`, { cache: 'no-store' });
        console.info('[playlist-open] fetch complete', { setId, source, status: response.status, ok: response.ok });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
          appendScanLog(`Failed to open playlist ${setId}: ${String(payload.error ?? `status ${response.status}`)}`, 'error', {
            category: 'playlist-open',
            setId,
            status: response.status,
            payload,
            source,
          });
          showToast(String(payload.error ?? 'Could not load playlist.'), 'error');
          return false;
        }
        const { set } = await response.json() as { set?: { tracks?: Record<string, unknown>[] } };
        activeSetId = setId;
        tracksDiv.style.display = '';
        const tracks = Array.isArray(set?.tracks) ? set.tracks : [];
        const totalDuration = tracks.reduce((sum, track) => {
          const duration = Number(track.duration ?? 0);
          return Number.isFinite(duration) ? sum + duration : sum;
        }, 0);
        updateSetHeaderMeta(setId, tracks.length, totalDuration);
        appendScanLog(`Playlist loaded: set=${setId} tracks=${tracks.length} source=${source}`, 'info', {
          category: 'playlist-open',
          setId,
          source,
          trackCount: tracks.length,
        });
        if (!tracks.length) {
          tracksDiv.innerHTML = '<div class="empty" style="padding:8px 0;">Empty playlist.</div><div class="set-drop-zone" data-set-id="' + setId + '">Drop tracks here to add</div>';
          bindSetDropZone(setItem, setId);
          return true;
        }
        const flow = summarizeFlow(tracks);
        const undoOrder = setReorderUndo.get(setId);
        const flowSummary = [
          flow.clashes
            ? `<strong class="flow-bad">${flow.clashes} clash${flow.clashes === 1 ? '' : 'es'}</strong>`
            : '<strong class="flow-good">No clashes</strong>',
          flow.workable ? `${flow.workable} need care` : '',
          flow.unknown ? `${flow.unknown} unknown` : '',
        ].filter(Boolean).join(' · ');
        const setRowMarkup = (t: Record<string, unknown>, index: number) => {
          const bpm = flowBpm(t);
          const key = flowKey(t);
          const genrePill = genrePillMarkup(t, preferences.genreDisplay === 'off' ? 'label' : preferences.genreDisplay);
          return `
          <div class="set-track-row" draggable="true" tabindex="0" data-set-id="${setId}" data-track-id="${esc(String(t.id ?? ''))}" data-entry-id="${esc(String(t.client_entry_id ?? ''))}" data-index="${index}" aria-label="${index + 1}. ${esc(t.artist ?? 'Unknown')} – ${esc(t.title ?? 'Untitled')}. Alt+Arrow keys to move.">
            <span class="set-track-grip" aria-hidden="true" title="Drag to reorder">⋮⋮</span>
            <span class="set-track-index">${index + 1}</span>
            <div class="set-track-main">
              <strong><button type="button" class="nav-link inline" data-nav-kind="artist" data-nav-value="${esc(t.artist ?? 'Unknown')}">${esc(t.artist ?? 'Unknown')}</button> - ${esc(t.title ?? 'Untitled')}</strong>
              <span>${genrePill ? `${genrePill} ` : ''}${albumNameFor(t) ? `<button type="button" class="nav-link inline subtle" data-nav-kind="album" data-nav-value="${esc(albumNameFor(t))}" data-nav-artist="${esc(t.artist ?? '')}">${esc(albumNameFor(t))}</button> · ` : ''}${bpm ? displayBpm(bpm, t.id as number) + ' BPM' : '--'} · ${esc(key ?? '--')}</span>
            </div>
            <span class="set-track-move">
              <button type="button" class="icon-btn set-move-btn" data-move="-1" aria-label="Move up" ${index === 0 ? 'disabled' : ''}>▲</button>
              <button type="button" class="icon-btn set-move-btn" data-move="1" aria-label="Move down" ${index === tracks.length - 1 ? 'disabled' : ''}>▼</button>
            </span>
            <button class="icon-btn danger remove-track-btn" data-set-id="${setId}" data-entry-id="${esc(String(t.client_entry_id ?? ''))}" title="Remove" aria-label="Remove from playlist">✕</button>
          </div>`;
        };
        tracksDiv.innerHTML = `
          <div class="set-flow" data-set-id="${setId}">
            <div class="set-flow-head">
              <span class="set-flow-summary">${flowSummary}</span>
              <span class="set-flow-actions">
                ${undoOrder ? `<button type="button" class="btn secondary set-undo-btn" data-set-id="${setId}">Undo move</button>` : ''}
                <button type="button" class="btn secondary set-export-btn" data-set-id="${setId}" aria-haspopup="menu">Export…</button>
              </span>
            </div>
            <div class="set-flow-chart-wrap"></div>
          </div>
          <div class="set-track-list">
            ${tracks.map((t, index) => setRowMarkup(t, index) + (index < tracks.length - 1 ? transitionBadgeMarkup(t, tracks[index + 1], index, setId) : '')).join('')}
          </div>
          <div class="set-drop-zone" data-set-id="${setId}">Drop tracks here to add</div><div class="set-suggestions" id="set-suggestions-${setId}"><div class="scan-log-entry info">Loading intelligent suggestions…</div></div>`;
        const chartWrap = tracksDiv.querySelector<HTMLElement>('.set-flow-chart-wrap');
        if (chartWrap) mountSetFlowChart(chartWrap, tracks);
        bindSetDropZone(setItem, setId);
        bindLibraryNavLinks(tracksDiv);
        const entryOrder = tracks.map((t) => String(t.client_entry_id ?? ''));
        const moveEntry = (from: number, to: number) => {
          if (to < 0 || to >= entryOrder.length || from === to) return;
          const next = [...entryOrder];
          const [moved] = next.splice(from, 1);
          next.splice(to, 0, moved);
          void reorderSet(setId, next, entryOrder, moved);
        };
        tracksDiv.querySelectorAll<HTMLElement>('.set-track-row[data-set-id]').forEach((row) => {
          const index = Number(row.dataset.index ?? -1);
          row.addEventListener('click', (event) => {
            if ((event.target as HTMLElement | null)?.closest('.remove-track-btn, .set-move-btn, [data-nav-kind]')) return;
            document.querySelector('[data-panel="track"]')?.dispatchEvent(new MouseEvent('click'));
            void selectTrack(String(row.dataset.trackId ?? ''), true, true, 0, { flash: true });
          });
          row.addEventListener('keydown', (event) => {
            if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
              event.preventDefault();
              event.stopPropagation();
              moveEntry(index, index + (event.key === 'ArrowUp' ? -1 : 1));
            } else if (event.key === 'Enter' && event.target === row) {
              event.preventDefault();
              row.click();
            }
          });
          row.addEventListener('contextmenu', (event) => {
            const trackId = Number(row.dataset.trackId ?? 0);
            if (!trackId || !trackById(trackId)) return;
            event.preventDefault();
            openTrackContextMenu(trackId, event.clientX, event.clientY, row);
          });
          row.addEventListener('dragstart', (event) => {
            const transfer = (event as DragEvent).dataTransfer;
            if (!transfer) return;
            transfer.setData('text/set-entry', String(row.dataset.entryId ?? ''));
            transfer.effectAllowed = 'move';
            row.classList.add('dragging');
          });
          row.addEventListener('dragend', () => {
            row.classList.remove('dragging');
            tracksDiv.querySelectorAll('.drop-before, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
          });
          const dropAfter = (event: DragEvent) => {
            const rect = row.getBoundingClientRect();
            return event.clientY > rect.top + rect.height / 2;
          };
          row.addEventListener('dragover', (event) => {
            const types = (event as DragEvent).dataTransfer?.types ?? [];
            if (!types.includes('text/set-entry') && !types.includes('text/track-id')) return;
            event.preventDefault();
            event.stopPropagation();
            const after = dropAfter(event as DragEvent);
            tracksDiv.querySelectorAll('.drop-before, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
            row.classList.add(after ? 'drop-after' : 'drop-before');
          });
          row.addEventListener('dragleave', () => row.classList.remove('drop-before', 'drop-after'));
          row.addEventListener('drop', (event) => {
            const transfer = (event as DragEvent).dataTransfer;
            if (!transfer) return;
            const after = dropAfter(event as DragEvent);
            row.classList.remove('drop-before', 'drop-after');
            const entryId = transfer.getData('text/set-entry');
            const libraryTrackId = Number(transfer.getData('text/track-id') || 0);
            if (!entryId && !libraryTrackId) return;
            event.preventDefault();
            event.stopPropagation();
            if (entryId) {
              const from = entryOrder.indexOf(entryId);
              if (from === -1) return;
              let to = index + (after ? 1 : 0);
              if (from < to) to -= 1;
              moveEntry(from, to);
              return;
            }
            // A library track dropped onto a row is inserted at that spot.
            playlistHeaderClickSuppressionUntil.set(setId, Date.now() + 1200);
            void insertTrackIntoSet(setId, libraryTrackId, index + (after ? 2 : 1));
          });
        });
        tracksDiv.querySelectorAll<HTMLElement>('.set-move-btn').forEach((button) => {
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            const row = button.closest<HTMLElement>('.set-track-row');
            const index = Number(row?.dataset.index ?? -1);
            if (index < 0) return;
            moveEntry(index, index + Number(button.dataset.move ?? 0));
          });
        });
        tracksDiv.querySelectorAll<HTMLElement>('.set-bridge-btn').forEach((button) => {
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            const index = Number(button.dataset.bridgeIndex ?? -1);
            const from = tracks[index];
            const to = tracks[index + 1];
            if (!from || !to) return;
            const exclude = new Set(tracks.map((t) => Number(t.id)));
            const bridge = pickBridgeTrack(from, to, libraryTracksSnapshot(), exclude);
            if (!bridge) {
              showToast('No track in your library mixes cleanly between these two. Try reordering instead.', 'info');
              return;
            }
            void insertTrackIntoSet(setId, Number(bridge.id), index + 2, `Added ${String(bridge.artist ?? 'Unknown')} – ${String(bridge.title ?? 'Untitled')} as a bridge.`);
          });
        });
        tracksDiv.querySelector<HTMLElement>('.set-export-btn')?.addEventListener('click', (event) => {
          event.stopPropagation();
          const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
          openExportMenu(setId, rect.left, rect.bottom + 4, event.currentTarget as HTMLElement);
        });
        tracksDiv.querySelector<HTMLElement>('.set-undo-btn')?.addEventListener('click', (event) => {
          event.stopPropagation();
          const previous = setReorderUndo.get(setId);
          if (!previous) return;
          setReorderUndo.delete(setId);
          void reorderSet(setId, previous, null);
        });
        if (options.focusEntryId) {
          tracksDiv.querySelector<HTMLElement>(`.set-track-row[data-entry-id="${CSS.escape(options.focusEntryId)}"]`)?.focus();
        }
        tracksDiv.querySelectorAll('.remove-track-btn').forEach((btn) => {
          btn.addEventListener('click', async (event) => {
            event.stopPropagation();
            const sid = parseInt((btn as HTMLElement).dataset.setId!, 10);
            const entryId = String((btn as HTMLElement).dataset.entryId ?? '').trim();
            if (!entryId) return;
            appendScanLog(`Removing track from playlist: set=${sid} entry=${entryId}`, 'info', {
              category: 'playlist-remove',
              setId: sid,
              entryId,
            });
            setReorderUndo.delete(sid);
            await fetch(`/api/sets/${sid}/tracks/${encodeURIComponent(entryId)}`, { method: 'DELETE' });
            await renderSetsPanel();
          });
        });
        const lastTrack = tracks[tracks.length - 1];
        if (lastTrack?.id) {
          const nextRes = await fetch(`/api/tracks/${lastTrack.id}?intent=${encodeURIComponent(nextTracksIntent)}`);
          const nextPayload = await nextRes.json();
          const suggestions = (nextPayload.next_tracks ?? []) as Record<string, unknown>[];
          const container = document.getElementById(`set-suggestions-${setId}`);
          if (container) {
            const pageSize = 6;
            const pageCount = Math.max(1, Math.ceil(suggestions.length / pageSize));
            const currentPage = Math.min(setSuggestionPageBySetId[setId] ?? 0, pageCount - 1);
            setSuggestionPageBySetId[setId] = currentPage;
            const pageSuggestions = suggestions.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
            container.innerHTML = `
              <div class="detail-section-head" style="margin:0 0 8px;">
                <h4 style="margin:0;">Playlist Intelligence</h4>
                <div class="detail-section-actions">
                  <span class="detail-page-indicator">Page ${currentPage + 1} / ${pageCount}</span>
                  <button type="button" class="icon-btn detail-page-btn" data-suggestion-page="prev" data-set-id="${setId}" ${currentPage === 0 ? 'disabled' : ''}>Previous</button>
                  <button type="button" class="icon-btn detail-page-btn" data-suggestion-page="next" data-set-id="${setId}" ${currentPage >= pageCount - 1 ? 'disabled' : ''}>Next</button>
                </div>
              </div>
              <div class="suggestions compact">
                ${pageSuggestions.map((item) => `
                  <div class="suggestion playlist-intelligence-row" data-track-id="${item.id}">
                    <div>
                      <strong>${esc(item.artist ?? 'Unknown')} - ${esc(item.title ?? 'Untitled')}</strong><br>
                      <small>${esc(item.reason ?? 'Suggested')} · ${displayBpm(item.effective_bpm, item.id as number)} BPM · ${esc(item.effective_key ?? '--')}</small>
                    </div>
                    <button type="button" class="icon-btn intelligence-add-btn" data-track-id="${item.id}" title="Add to playlist" aria-label="Add to playlist">+</button>
                  </div>
                `).join('') || '<div class="empty">No recommendations available.</div>'}
              </div>
            `;
            container.querySelectorAll('.suggestion[data-track-id]').forEach((card) => {
              (card as HTMLElement).draggable = true;
              card.addEventListener('click', () => {
                document.querySelector('[data-panel="track"]')?.dispatchEvent(new MouseEvent('click'));
                void selectTrack((card as HTMLElement).dataset.trackId!, false);
              });
              card.addEventListener('dragstart', (event) => {
                const trackId = (card as HTMLElement).dataset.trackId ?? '';
                const transfer = (event as DragEvent).dataTransfer;
                transfer?.setData('text/track-id', trackId);
                if (transfer) transfer.effectAllowed = 'copy';
                (card as HTMLElement).classList.add('dragging');
              });
              card.addEventListener('dragend', () => {
                (card as HTMLElement).classList.remove('dragging');
              });
            });
            container.querySelectorAll('.intelligence-add-btn[data-track-id]').forEach((button) => {
              button.addEventListener('click', async (event) => {
                event.stopPropagation();
                const trackId = Number((button as HTMLElement).dataset.trackId ?? 0);
                if (!trackId) return;
                appendScanLog(`Playlist Intelligence add requested: set=${setId} track=${trackId}`, 'info', {
                  category: 'playlist-intelligence',
                  setId,
                  trackId,
                });
                const response = await fetch(`/api/sets/${setId}/tracks`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ track_id: trackId }),
                });
                if (!response.ok) {
                  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
                  appendScanLog(`Playlist Intelligence add failed: set=${setId} track=${trackId} status=${response.status} error=${String(payload.error ?? 'unknown')}`, 'error', {
                    category: 'playlist-intelligence',
                    setId,
                    trackId,
                    status: response.status,
                    payload,
                  });
                  showToast(String(payload.error ?? 'Could not add track to playlist.'), 'error');
                  return;
                }
                appendScanLog(`Playlist Intelligence add succeeded: set=${setId} track=${trackId}`, 'success', {
                  category: 'playlist-intelligence',
                  setId,
                  trackId,
                });
                playlistHeaderClickSuppressionUntil.set(setId, Date.now() + 1200);
                showToast('Track added to playlist.', 'success');
                await openSetPlaylist(setId, { source: 'playlist-intelligence', keepExpanded: true });
              });
            });
            container.querySelectorAll<HTMLButtonElement>('[data-suggestion-page][data-set-id]').forEach((button) => {
              button.addEventListener('click', () => {
                const buttonSetId = Number(button.dataset.setId ?? 0);
                if (buttonSetId !== setId) return;
                const direction = button.dataset.suggestionPage === 'next' ? 1 : -1;
                const nextPage = Math.max(0, Math.min(pageCount - 1, (setSuggestionPageBySetId[setId] ?? 0) + direction));
                if (nextPage === setSuggestionPageBySetId[setId]) return;
                setSuggestionPageBySetId[setId] = nextPage;
                appendScanLog(`Playlist Intelligence page changed: set=${setId} page=${nextPage + 1}/${pageCount}`, 'info', {
                  category: 'playlist-intelligence',
                  setId,
                  page: nextPage + 1,
                  pageCount,
                });
                void renderSetsPanel();
              });
            });
          }
        }
        return true;
      }

      setsPanel.querySelectorAll('.delete-set-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const setId = (btn as HTMLElement).dataset.setId!;
          if (!confirm('Delete this playlist?')) return;
          await fetch(`/api/sets/${setId}`, { method: 'DELETE' });
          renderSetsPanel();
        });
      });

      setsPanel.querySelectorAll<HTMLElement>('.set-item[data-set-id]').forEach((item) => {
        const setId = parseInt(item.dataset.setId!, 10);
        bindSetDropZone(item, setId);
        const tracksList = document.getElementById(`set-tracks-${setId}`);
        if (tracksList) tracksList.dataset.setId = String(setId);
      });
      if (activeSetId !== null) {
        const restoredSetId = activeSetId;
        appendScanLog(`Restoring open playlist after render: set=${restoredSetId}`, 'info', {
          category: 'playlist-open',
          setId: restoredSetId,
          source: 'render-restore',
          action: 'restore',
        });
        void openSetPlaylist(restoredSetId, { source: 'render-restore', keepExpanded: true });
      }

    }

    function attachNewSetForm() {
      const input = document.getElementById('new-set-name') as HTMLInputElement;
      const btn = document.getElementById('create-set-btn') as HTMLButtonElement;
      if (!btn || !input) return;
      const create = async () => {
        const name = input.value.trim();
        if (!name) return;
        const response = await fetch('/api/sets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => null) as { error?: string } | null;
          showToast(payload?.error || 'Could not create playlist.', 'error');
          return;
        }
        input.value = '';
        await renderSetsPanel();
      };
      btn.addEventListener('click', create);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
    }

    async function loadLibraryOverview() {
      const res = await fetch('/api/library');
      if (!res.ok) return;
      libraryOverview = await res.json();
      renderLibraryPanel();
    }

    async function loadRuntimeHealth() {
      const res = await fetch('/api/health');
      if (!res.ok) return;
      runtimeHealth = (await res.json()).runtime ?? null;
      if (googleAuthUiEnabled) {
        await refreshServerAccountAccess({ registerDevice: true });
      }
      const issues: string[] = [];
      if (!runtimeHealth?.python_ok) issues.push(`Python runtime unavailable${runtimeHealth?.python_error ? `: ${String(runtimeHealth.python_error)}` : ''}`);
      if (!runtimeHealth?.database_url_set) issues.push('Local database unavailable');
      if (issues.length) {
        warningBanner.style.display = 'block';
        warningBanner.innerHTML = `<strong>Startup diagnostics:</strong> ${esc(issues.join(' | '))}`;
      } else if (warningBanner.textContent?.includes('Startup diagnostics:')) {
        warningBanner.style.display = 'none';
      }
      renderLibraryPanel();
      renderActivityPanel();
      syncGoogleAuthEntryPoint();
      syncAddMusicUi();
      if (googleSignedInUser()) {
        stopGoogleSignInPoll();
        closeModal(vpnWarningModal);
        closeModal(googleAuthUpsellModal);
      }
      maybeOpenGoogleAuthUpsell();
    }

    async function loadWatchFolders() {
      const res = await fetch('/api/watch');
      if (!res.ok) return;
      watchFolders = (await res.json()).watches ?? [];
      renderActivityPanel();
    }

    function applySmartCrate(query: string) {
      if (query === 'duplicate:true' || query === 'duplicate' || query === 'duplicates') {
        searchEl.value = 'duplicate:true';
        void loadTracks(searchEl.value.trim());
        openPanel('track');
        return;
      }
      if (query === 'bpm:missing') {
        if (showOnlyNoBpmEl) showOnlyNoBpmEl.checked = true;
        loadTracks(searchEl.value.trim());
        return;
      }
      if (query === 'ignored:true') {
        searchEl.value = '';
        renderList(tracks.filter((track) => Boolean(track.ignored)));
        return;
      }
      if (query === 'art:missing') {
        searchEl.value = '';
        renderList(tracks.filter((track) => !track.album_art_url));
        return;
      }
      if (query === 'art:review') {
        searchEl.value = '';
        renderList(tracks.filter((track) => ['needs_review', 'missing', 'conflict'].includes(String(track.album_art_review_status ?? ''))));
        return;
      }
      if (query === 'spotify:missing') {
        renderList(tracks.filter((track) => !track.spotify_id));
        return;
      }
      if (query === 'decode:failed') {
        renderList(tracks.filter((track) => String(track.decode_failed ?? '') === 'true'));
        return;
      }
      if (query === 'key:missing') {
        renderList(tracks.filter((track) => !track.effective_key));
        return;
      }
    }

    function startReviewMode(kind: 'art' | 'key' | 'decode' | 'attention') {
      const candidate = tracks.find((track) => {
        if (kind === 'art') return !track.album_art_url;
        if (kind === 'key') return !track.effective_key;
        if (kind === 'decode') return String(track.decode_failed ?? '') === 'true';
        return trackNeedsAttention(track);
      });
      if (!candidate) {
        showToast('Nothing to review in that category.', 'info');
        return;
      }
      if (kind === 'art') setActiveQuickFilter('missing-art');
      else if (kind === 'key') setActiveQuickFilter('missing-key');
      else if (kind === 'decode') setActiveQuickFilter('decode-failed');
      else setActiveQuickFilter('needs-attention');
      openPanel('track');
      void selectTrack(String(candidate.id), false);
    }

    function renderLibraryPanel() {
      if (!libraryOverview) {
        libraryPanel.innerHTML = `
          <div class="collection-tools">
            <label class="preference-row collection-toggle">
              <input id="hide-duplicate-copies" type="checkbox" ${preferences.hideDuplicateCopies ? 'checked' : ''} />
              <span>Hide duplicate copies</span>
            </label>
          </div>
          ${appearanceSettingsMarkup()}
          <div class="empty">Loading collection tools…</div>
        `;
        syncHideDuplicateCopiesControl();
        return;
      }

      const smartCrates = (libraryOverview.smart_crates as Record<string, unknown>[]) ?? [];
      const duplicates = (libraryOverview.duplicates as Record<string, unknown>[]) ?? [];
      const artists = (libraryOverview.artists as Record<string, unknown>[]) ?? [];
      const recentScans = scanHistory.slice(0, 5);
      const googleOauth = googleOauthRuntimeSummary();
      const googleOauthConfigured = googleOauth?.configured === true;
      const googleDrive = googleDriveRuntimeSummary();
      const googleUser = googleSignedInUser();
      const dropboxOauth = cloudProviderRuntimeSummary('dropbox');
      const accountUser = serverAccountSession?.user && typeof serverAccountSession.user === 'object'
        ? serverAccountSession.user as Record<string, unknown>
        : null;
      const accountEntitlementChips = serverEntitlements.size
        ? [...serverEntitlements].sort().map((capability) => `<span class="chip subtle">${esc(formatCapabilityLabel(capability))}</span>`).join('')
        : '';
      const collectionToolsMarkup = `
        <div class="collection-tools">
          <label class="preference-row collection-toggle">
            <input id="hide-duplicate-copies" type="checkbox" ${preferences.hideDuplicateCopies ? 'checked' : ''} />
            <span>Hide duplicate copies</span>
          </label>
        </div>
        ${appearanceSettingsMarkup()}
      `;
      const googleDriveCardMarkup = hasProFeatures ? `
          <section class="library-card">
            <div class="scan-log-head"><strong>Google Drive Import</strong></div>
            <div class="scan-preflight">Import audio file metadata from the connected Google Drive account into DJ Assist. Imported Drive items are added to the Songs list locally and synced to the server.</div>
            <div class="scan-preflight">Selected scope: ${esc(googleDriveImportStage === 'idle' ? selectedGoogleDriveFolderLabel() : googleDriveImportScopeLabel)}</div>
            <div class="scan-preflight" id="google-drive-import-status" data-state="${esc(googleDriveImportStatusState)}">${esc(googleDriveImportStage === 'idle' ? googleDriveRuntimeLabel() : googleDriveImportStatusMessage)}</div>
            <div class="google-drive-import-progress-card" id="google-drive-import-progress-card" data-state="${esc(googleDriveImportStage)}">
              <div class="google-drive-import-progress-head">
                <div>
                  <strong id="google-drive-import-stage-label">${esc(googleDriveImportStageLabel)}</strong>
                  <span id="google-drive-import-stage-detail">${esc(googleDriveImportStageDetail)}</span>
                </div>
                <strong id="google-drive-import-stage-count">${googleDriveImportStageTotal > 0 ? esc(`${googleDriveImportStageCurrent} / ${googleDriveImportStageTotal}`) : (googleDriveImportBusy ? 'Working…' : '--')}</strong>
              </div>
              <div class="google-drive-import-stage-line">
                <span>Current stage</span>
                <strong id="google-drive-import-stage-badge">${esc(googleDriveImportStageLabel)}</strong>
              </div>
              <div class="google-drive-import-progress-track">
                <div
                  class="google-drive-import-progress-bar ${googleDriveImportStageTotal > 0 ? '' : (googleDriveImportBusy ? 'indeterminate' : '')}"
                  id="google-drive-import-stage-bar"
                  data-indeterminate="${googleDriveImportStageTotal > 0 ? 'false' : (googleDriveImportBusy ? 'true' : 'false')}"
                  style="width:${googleDriveImportStageTotal > 0 ? `${Math.min(100, (googleDriveImportStageCurrent / Math.max(1, googleDriveImportStageTotal)) * 100)}%` : (googleDriveImportBusy ? '100%' : '0%')}"
                ></div>
              </div>
              <div class="google-drive-import-progress-meta">
                <span id="google-drive-import-stage-meta">${esc(googleDriveImportStageMeta)}</span>
                <span id="google-drive-import-stage-mode">${googleDriveImportStageTotal > 0 ? 'Measured progress' : (googleDriveImportBusy ? 'Stage progress' : 'Waiting')}</span>
                <span id="google-drive-import-stage-scope">${esc(googleDriveImportScopeLabel)}</span>
              </div>
            </div>
            <div class="scan-preflight subtle">${isDebugFlavor ? 'Detailed import events are shown in Activity.' : 'Import progress is shown here while the job runs.'}</div>
            <div class="buttons">
              <button type="button" class="btn" id="google-drive-import-btn" ${googleUser && googleDrive?.connected ? '' : 'disabled'}>Import Google Drive Metadata</button>
              <button type="button" class="btn secondary" id="google-drive-preview-btn" ${googleUser && googleDrive?.connected ? '' : 'disabled'}>${googleDriveFilesLoaded ? 'Refresh Drive Files' : 'Preview Drive Files'}</button>
              <button type="button" class="btn secondary" id="google-drive-folder-picker-btn" ${googleUser && googleDrive?.connected ? '' : 'disabled'}>Choose Drive Folder</button>
              <button type="button" class="btn secondary" id="google-drive-connect-btn">${googleUser ? 'Manage Google' : 'Sign in with Google'}</button>
            </div>
          </section>
      ` : '';
      const cloudProviderImportCardsMarkup = hasProFeatures ? `
          <section class="library-card">
            <div class="scan-log-head"><strong>Dropbox Import</strong></div>
            <div class="scan-preflight">Dropbox can be used as a cloud import source in pro builds.</div>
            <div class="scan-preflight" id="dropbox-oauth-status">${esc(cloudProviderStatusLabel('dropbox'))}</div>
            <div class="scan-preflight">${dropboxOauth?.configured ? `Configured${String(dropboxOauth?.client_id_masked ?? '') ? ` · ${String(dropboxOauth?.client_id_masked ?? '')}` : ''}${Boolean(dropboxOauth?.has_secret) ? ' · secret saved' : ''}` : 'Not configured yet.'}</div>
            <div class="google-drive-import-progress-card cloud-import-progress-card" id="dropbox-import-progress-card" data-state="${esc(cloudImportState.dropbox.stage)}"${cloudImportState.dropbox.stage === 'idle' && !cloudImportState.dropbox.busy ? ' hidden' : ''}>
              <div class="google-drive-import-progress-head cloud-import-progress-head">
                <div>
                  <strong id="dropbox-import-stage-label">${esc(cloudImportState.dropbox.label)}</strong>
                  <span id="dropbox-import-stage-detail">${esc(cloudImportState.dropbox.detail)}</span>
                </div>
                <strong id="dropbox-import-stage-count">${cloudImportState.dropbox.total > 0 ? esc(`${cloudImportState.dropbox.current} / ${cloudImportState.dropbox.total}`) : (cloudImportState.dropbox.busy ? 'Working…' : '--')}</strong>
              </div>
              <div class="google-drive-import-stage-line cloud-import-stage-line">
                <span>Current stage</span>
                <strong id="dropbox-import-stage-badge">${esc(cloudImportState.dropbox.label)}</strong>
              </div>
              <div class="google-drive-import-progress-track cloud-import-progress-track">
                <div
                  class="google-drive-import-progress-bar cloud-import-progress-bar ${cloudImportState.dropbox.total > 0 ? '' : (cloudImportState.dropbox.busy ? 'indeterminate' : '')}"
                  id="dropbox-import-stage-bar"
                  data-indeterminate="${cloudImportState.dropbox.total > 0 ? 'false' : (cloudImportState.dropbox.busy ? 'true' : 'false')}"
                  style="width:${cloudImportState.dropbox.total > 0 ? `${Math.min(100, (cloudImportState.dropbox.current / Math.max(1, cloudImportState.dropbox.total)) * 100)}%` : (cloudImportState.dropbox.busy ? '100%' : '0%')}"
                ></div>
              </div>
              <div class="google-drive-import-progress-meta cloud-import-progress-meta">
                <span id="dropbox-import-stage-meta">${esc(cloudImportState.dropbox.meta)}</span>
                <span id="dropbox-import-stage-mode">${cloudImportState.dropbox.total > 0 ? 'Measured progress' : (cloudImportState.dropbox.busy ? 'Stage progress' : 'Waiting')}</span>
                <span id="dropbox-import-stage-scope">${esc(cloudImportState.dropbox.scopeLabel)}</span>
              </div>
            </div>
            <div class="buttons">
              <button type="button" class="btn secondary" id="dropbox-oauth-start-btn">${dropboxOauth?.configured ? 'Sign in with Dropbox' : 'Sign in with Dropbox'}</button>
              <button type="button" class="btn" id="dropbox-import-btn" ${dropboxOauth?.configured ? '' : 'disabled'}>Browse Dropbox Folder</button>
            </div>
          </section>
      ` : '';
      const recentImportsMarkup = isDebugFlavor ? `
        <section class="library-card">
          <div class="scan-log-head"><strong>Recent Imports</strong></div>
          <div class="scan-preflight">${recentScans.length ? `Latest scan: ${esc(String(recentScans[0].directory ?? 'Unknown folder'))}` : 'No scan history yet.'}</div>
          <div class="scan-preflight">${recentScans.length
            ? (() => {
              const latest = recentScans[0];
              const summary = latest.summary && typeof latest.summary === 'object' ? latest.summary as Record<string, unknown> : {};
              return `Summary: ${esc(Number(summary.scanned ?? 0))} scanned · ${esc(Number(summary.analyzed ?? 0))} analyzed · ${esc(Number(summary.errors ?? 0))} errors`;
            })()
            : 'Recent scan summaries will appear here after each import.'}</div>
          <div class="scan-history">
            ${recentScans.length
              ? recentScans.map((job) => {
                const summary = job.summary && typeof job.summary === 'object' ? job.summary as Record<string, unknown> : {};
                const createdAt = String(job.created_at ?? job.createdAt ?? '').trim();
                const createdLabel = createdAt ? new Date(createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Unknown time';
                const status = String(job.status ?? 'unknown');
                return `
                  <div class="scan-history-item">
                    <strong>${esc(String(job.directory ?? 'Unknown folder'))}</strong>
                    <span>${esc(status)} · ${esc(createdLabel)}</span>
                    <span>${esc(Number(summary.scanned ?? 0))} scanned · ${esc(Number(summary.analyzed ?? 0))} analyzed · ${esc(Number(summary.errors ?? 0))} errors</span>
                  </div>
                `;
              }).join('')
              : '<div class="empty">No scan history yet.</div>'}
          </div>
        </section>
      ` : '';
      const duplicateGroupsMarkup = isDebugFlavor ? `
        <section class="library-card">
          <div class="scan-log-head"><strong>Duplicate Detection</strong></div>
          <div class="scan-preflight">${duplicates.length ? `${duplicates.length} duplicate group${duplicates.length === 1 ? '' : 's'} detected.` : 'No duplicates detected yet.'}</div>
          <div class="buttons">
            <button type="button" class="btn secondary" id="show-duplicate-tracks-btn">${duplicates.length ? 'Show Duplicates' : 'Refresh Duplicates'}</button>
          </div>
          <div class="duplicate-list">
            ${duplicates.slice(0, 5).map((group) => {
              const tracksInGroup = Array.isArray(group.tracks) ? group.tracks as Record<string, unknown>[] : [];
              const label = String(group.type ?? 'signature');
              const key = String(group.key ?? '');
              return `
                <div class="duplicate-group">
                  <details open>
                    <summary>${esc(label)} · ${esc(key)} · ${tracksInGroup.length} tracks</summary>
                    <div class="suggestions compact">
                      ${tracksInGroup.map((track) => `
                        <div class="suggestion" data-track-id="${esc(String(track.id ?? ''))}">
                          <strong>${esc(track.artist ?? 'Unknown Artist')} - ${esc(track.title ?? 'Untitled')}</strong><br>
                          <small>${esc(track.album ?? '')} · ${esc(track.path ?? '')}</small>
                        </div>
                      `).join('')}
                    </div>
                  </details>
                </div>
              `;
            }).join('') || '<div class="empty">No duplicate groups.</div>'}
          </div>
        </section>
      ` : '';
      const visibleMissingArtCount = visibleTracksOrdered().filter((track) => !track.album_art_url).length;
      const totalTrackCount = tracks.length;
      const totalMissingArtCount = tracks.filter((track) => !track.album_art_url).length;
      const artworkToolsMarkup = `
        <section class="library-card">
          <div class="scan-log-head"><strong>Artwork Analysis</strong></div>
          <div class="artwork-analysis-progress" id="artwork-analysis-progress"${artworkAnalysisState === 'idle' ? ' hidden' : ''} data-state="${esc(artworkAnalysisState)}">
            <div class="artwork-analysis-progress-head">
              <strong id="artwork-analysis-status">${artworkAnalysisState === 'running'
                ? 'Artwork analysis running'
                : artworkAnalysisState === 'success'
                  ? 'Artwork analysis complete'
                  : artworkAnalysisState === 'error'
                    ? 'Artwork analysis finished with errors'
                    : 'Artwork analysis idle'}</strong>
              <span id="artwork-analysis-meta">${artworkAnalysisCurrent} / ${artworkAnalysisTotal}</span>
            </div>
            <div class="artwork-analysis-progress-track">
              <div class="artwork-analysis-progress-bar" id="artwork-analysis-progress-bar" style="width:${artworkAnalysisTotal > 0 ? `${Math.min(100, (artworkAnalysisCurrent / Math.max(1, artworkAnalysisTotal)) * 100)}%` : '0%'}" />
            </div>
            <div class="artwork-analysis-progress-detail" id="artwork-analysis-detail">${esc(artworkAnalysisDetail)}</div>
          </div>
          <div class="scan-preflight">${totalTrackCount ? `${totalMissingArtCount} of ${totalTrackCount} loaded tracks are still missing art.` : 'Load the collection to analyze artwork.'}</div>
          <div class="scan-preflight">Use the visible action for the current filtered list, or force a full artwork pass across every loaded track.</div>
          <div class="buttons">
            <button type="button" class="btn" id="fill-visible-missing-art-btn" ${visibleMissingArtCount > 0 ? '' : 'disabled'}>Fill Visible Missing Art</button>
            <button type="button" class="btn secondary" id="analyze-all-artwork-btn" ${totalTrackCount > 0 ? '' : 'disabled'}>Analyze All Artwork</button>
          </div>
        </section>
      `;

      libraryPanel.innerHTML = `
        <div class="library-grid">
          ${collectionToolsMarkup}
          ${googleAuthUiEnabled ? `
            <section class="library-card">
              <div class="scan-log-head"><strong>Account Status</strong></div>
              <div class="scan-preflight">
                ${googleUser
                  ? `${esc(String(accountUser?.email ?? googleUser.email ?? googleUser.name ?? 'Google user'))} · ${esc(accountPlanSummary())}`
                  : isDebugFlavor
                    ? 'Debug build keeps account-gated features available for development.'
                    : 'Sign in with Google to connect your account.'}
              </div>
              ${isDebugFlavor ? `<div class="scan-preflight">
                Debug build: account checks are visible, but gated features stay unlocked for development.
              </div>` : ''}
              ${accountEntitlementChips ? `<div class="chips">${accountEntitlementChips}</div>` : ''}
              <div class="buttons">
                <button type="button" class="btn secondary" id="account-status-google-btn">${googleUser ? 'Manage Google' : 'Sign in with Google'}</button>
              </div>
            </section>
          ` : ''}
          <section class="library-card">
            <div class="scan-log-head"><strong>Library Reset</strong></div>
            <div class="scan-preflight">Clear tracks, playlists, scan history, and watched folders from this app database.</div>
            <div class="buttons">
              <button type="button" class="btn danger" id="reset-library-data-btn">Reset Library Data</button>
            </div>
          </section>
          ${recentImportsMarkup}
          ${duplicateGroupsMarkup}
          ${artworkToolsMarkup}
          ${googleDriveCardMarkup}
          ${cloudProviderImportCardsMarkup}
          <section class="library-card">
            <div class="scan-log-head"><strong>Preferences</strong></div>
            <div class="preferences-list">
              <label class="preference-row"><input id="pref-row-effects" type="checkbox" ${preferences.rowEffects ? 'checked' : ''} /><span>Row effects (hover motion, quick actions, key dots, waveform)</span></label>
              <label class="preference-row"><input id="pref-row-waveform" type="checkbox" ${preferences.rowWaveform ? 'checked' : ''} ${preferences.rowEffects ? '' : 'disabled'} /><span>Waveform on the selected song in the list</span></label>
              <label class="preference-row"><input id="pref-autoplay-on-select" type="checkbox" ${preferences.autoplayOnSelect ? 'checked' : ''} /><span>Autoplay when selecting tracks</span></label>
              <label class="preference-row"><input id="pref-load-library-on-startup" type="checkbox" ${preferences.loadLibraryOnStartup ? 'checked' : ''} /><span>Load existing library on startup</span></label>
              <label class="preference-row"><input id="pref-scan-progress-toasts" type="checkbox" ${preferences.scanProgressToasts ? 'checked' : ''} /><span>Show scan progress toasts</span></label>
              <label class="preference-field">
                <span>Default list density</span>
                <select id="pref-default-list-density">
                  <option value="comfortable" ${preferences.defaultListDensity === 'comfortable' ? 'selected' : ''}>Comfortable</option>
                  <option value="compact" ${preferences.defaultListDensity === 'compact' ? 'selected' : ''}>Compact</option>
                </select>
              </label>
              <div class="preference-columns">
                <strong>Track list columns</strong>
                <label class="preference-row"><input id="pref-col-album" type="checkbox" ${preferences.listShowAlbum ? 'checked' : ''} /><span>Album</span></label>
                <label class="preference-row"><input id="pref-col-bitrate" type="checkbox" ${preferences.listShowBitrate ? 'checked' : ''} /><span>Bitrate</span></label>
                <label class="preference-row"><input id="pref-col-bpm-source" type="checkbox" ${preferences.listShowBpmSource ? 'checked' : ''} /><span>BPM source</span></label>
                <label class="preference-row"><input id="pref-col-key" type="checkbox" ${preferences.listShowKey ? 'checked' : ''} /><span>Key</span></label>
                <label class="preference-row"><input id="pref-col-length" type="checkbox" ${preferences.listShowLength ? 'checked' : ''} /><span>Length</span></label>
                <label class="preference-row"><input id="pref-col-source-path" type="checkbox" ${preferences.listShowSourcePath ? 'checked' : ''} /><span>Show song path in songs pane</span></label>
              </div>
            </div>
          </section>
          ${hasProFeatures ? `<section class="library-card">
            <div class="scan-log-head"><strong>Scan Profile</strong></div>
            <div class="preferences-list">
              <label class="preference-field">
                <span>Profile</span>
                <select id="scan-profile-mode">
                  <option value="auto" ${String(scanProfileRuntimeSummary()?.selected_mode ?? 'auto') === 'auto' ? 'selected' : ''}>Auto</option>
                  <option value="low" ${String(scanProfileRuntimeSummary()?.selected_mode ?? 'auto') === 'low' ? 'selected' : ''}>Low</option>
                  <option value="high" ${String(scanProfileRuntimeSummary()?.selected_mode ?? 'auto') === 'high' ? 'selected' : ''}>High</option>
                </select>
              </label>
              <div class="scan-preflight" id="scan-profile-status" data-state="idle">${esc(scanProfileRuntimeLabel())}</div>
              <div class="scan-preflight">Auto chooses a conservative or faster scan setup based on this Mac. Manual Low and High apply immediately to future scans and persist across restarts.</div>
              <div class="buttons">
                <button type="button" class="btn" id="scan-profile-save-btn">Save Scan Profile</button>
              </div>
            </div>
          </section>` : ''}
          ${isDebugFlavor ? `<section class="library-card">
            <div class="scan-log-head"><strong>Fast Scan Server</strong></div>
            <div class="preferences-list">
              <label class="preference-row"><input id="server-sync-enabled" type="checkbox" ${serverRuntimeSummary()?.enabled !== false ? 'checked' : ''} /><span>Send scan results to DJ Assist Server</span></label>
              <label class="preference-row"><input id="server-local-debug" type="checkbox" ${serverRuntimeSummary()?.localDebug ? 'checked' : ''} /><span>Local debug server</span></label>
              <label class="preference-field">
                <span>Server URL</span>
                <input id="server-url" value="${esc(String(serverRuntimeSummary()?.serverUrl ?? ''))}" autocomplete="off" spellcheck="false" />
              </label>
              <label class="preference-field">
                <span>Local server URL</span>
                <input id="server-local-url" value="${esc(String(serverRuntimeSummary()?.localServerUrl ?? 'http://localhost:3001'))}" autocomplete="off" spellcheck="false" />
              </label>
              <div class="scan-preflight" id="server-sync-status" data-state="idle">${esc(serverRuntimeLabel())}</div>
              <div class="scan-preflight">Google sign-in is optional. Signed-in users can fetch exact matches before local analysis; anonymous users only upload scan results.</div>
              <label class="preference-field">
                <span>Google Client ID</span>
                <input id="google-client-id" placeholder="${esc(String(googleOauth?.client_id_masked ?? 'Paste Google OAuth Client ID'))}" autocomplete="off" spellcheck="false" />
              </label>
              <label class="preference-field">
                <span>Google Client Secret</span>
                <input id="google-client-secret" type="password" placeholder="${googleOauth?.has_secret ? 'Saved secret on file' : 'Paste Google OAuth Client Secret'}" autocomplete="off" spellcheck="false" />
              </label>
              <div class="scan-preflight">Development setup only. Production builds include the app OAuth client automatically.</div>
              <div class="scan-preflight" id="google-oauth-status" data-state="idle">${esc(googleOauthRuntimeLabel())}</div>
              <div class="buttons">
                <button type="button" class="btn" id="server-settings-save-btn">Save Server Settings</button>
                <button type="button" class="btn" id="google-oauth-save-btn">Save Google Settings</button>
                <button type="button" class="btn" id="google-sign-in-btn">Sign in with Google</button>
                <button type="button" class="btn secondary" id="google-sign-out-btn">Sign out</button>
              </div>
            </div>
          </section>` : ''}
          ${isDebugFlavor ? `<section class="library-card" hidden>
            <div class="scan-log-head"><strong>Spotify Credentials</strong></div>
            <div class="preferences-list">
              <label class="preference-field">
                <span>Client ID</span>
                <input id="spotify-client-id" placeholder="${esc(String(spotifyRuntimeSummary()?.client_id_masked ?? 'Paste Spotify Client ID'))}" autocomplete="off" spellcheck="false" />
              </label>
              <label class="preference-field">
                <span>Client Secret</span>
                <input id="spotify-client-secret" type="password" placeholder="${spotifyRuntimeSummary()?.has_secret ? 'Saved secret on file' : 'Paste Spotify Client Secret'}" autocomplete="off" spellcheck="false" />
              </label>
              <div class="scan-preflight" id="spotify-credentials-status" data-state="idle">${esc(spotifyRuntimeLabel())}</div>
              <div class="buttons">
                <button type="button" class="btn" id="spotify-save-test-btn">Save &amp; Test</button>
                <button type="button" class="btn" id="spotify-test-saved-btn">Test Saved</button>
              </div>
            </div>
          </section>` : ''}
          ${isDebugFlavor ? `<section class="library-card" hidden>
            <div class="scan-log-head"><strong>Smart Crates</strong></div>
            <div class="chips">
              ${smartCrates.map((crate) => `<button type="button" class="chip nav-chip smart-crate-btn" data-query="${esc(crate.query)}">${esc(crate.label)} · ${esc(crate.count)}</button>`).join('')}
            </div>
          </section>` : ''}
          ${isDebugFlavor ? `<section class="library-card" hidden>
            <div class="scan-log-head"><strong>Artist Browser</strong></div>
            <div class="scan-history">
              ${artists.map((artist) => `
                <div class="scan-history-item">
                  <strong><button type="button" class="nav-link inline artist-browser-btn" data-artist="${esc(artist.name)}">${esc(artist.name)}</button></strong>
                  <span>${esc(artist.track_count)} tracks · ${esc(artist.album_count)} albums</span>
                  <span>${esc((artist.albums as string[]).join(', '))}</span>
                </div>
              `).join('')}
            </div>
          </section>` : ''}
        </div>
      `;
      syncHideDuplicateCopiesControl();

      libraryPanel.querySelectorAll('.smart-crate-btn[data-query]').forEach((button) => {
        button.addEventListener('click', () => {
          document.querySelector('[data-panel="track"]')?.dispatchEvent(new MouseEvent('click'));
          applySmartCrate((button as HTMLElement).dataset.query ?? '');
        });
      });
      libraryPanel.querySelectorAll('.review-mode-btn[data-review-kind]').forEach((button) => {
        button.addEventListener('click', () => {
          startReviewMode(((button as HTMLElement).dataset.reviewKind as 'art' | 'key' | 'decode' | 'attention') ?? 'attention');
        });
      });
      document.getElementById('show-duplicate-tracks-btn')?.addEventListener('click', () => {
        searchEl.value = 'duplicate:true';
        void loadTracks(searchEl.value.trim());
        openPanel('track');
      });
      document.getElementById('fill-visible-missing-art-btn')?.addEventListener('click', () => {
        const ids = visibleTracksOrdered()
          .filter((track) => !track.album_art_url)
          .map((track) => Number(track.id))
          .filter((id) => Number.isFinite(id));
        void reanalyzeArtBulk(ids, { label: 'visible filtered tracks' });
      });
      document.getElementById('analyze-all-artwork-btn')?.addEventListener('click', () => {
        analyzeAllArtworkFromLoadedTracks();
      });
      libraryPanel.querySelectorAll('.artist-browser-btn[data-artist]').forEach((button) => {
        button.addEventListener('click', () => {
          navigateLibrary('artist', (button as HTMLElement).dataset.artist ?? '');
          document.querySelector('[data-panel="track"]')?.dispatchEvent(new MouseEvent('click'));
        });
      });
      libraryPanel.querySelectorAll('.album-browser-btn[data-album]').forEach((button) => {
        button.addEventListener('click', () => {
          navigateLibrary('album', (button as HTMLElement).dataset.album ?? '', (button as HTMLElement).dataset.artist ?? '');
          document.querySelector('[data-panel="track"]')?.dispatchEvent(new MouseEvent('click'));
        });
      });
      libraryPanel.querySelectorAll('.duplicate-group .suggestion[data-track-id]').forEach((card) => {
        card.addEventListener('click', () => {
          document.querySelector('[data-panel="track"]')?.dispatchEvent(new MouseEvent('click'));
          void selectTrack((card as HTMLElement).dataset.trackId!, false);
        });
      });
      libraryPanel.querySelectorAll('.cover-review-open-btn[data-track-id]').forEach((button) => {
        button.addEventListener('click', () => {
          document.querySelector('[data-panel="track"]')?.dispatchEvent(new MouseEvent('click'));
          void selectTrack((button as HTMLElement).dataset.trackId!, false);
        });
      });
      libraryPanel.querySelectorAll('.cover-review-approve-btn[data-track-id], .cover-review-mark-btn[data-track-id]').forEach((button) => {
        button.addEventListener('click', async () => {
          const trackId = parseInt((button as HTMLElement).dataset.trackId ?? '0', 10);
          const status = String((button as HTMLElement).dataset.status ?? 'approved');
          if (!trackId) return;
          await saveTrackMetadata(trackId, {
            album_art_review_status: status,
            album_art_review_notes: status === 'approved' ? 'manual approval from library review queue' : 'marked for manual cover review',
          });
        });
      });
      document.getElementById('pref-row-effects')?.addEventListener('change', (event) => {
        preferences.rowEffects = (event.currentTarget as HTMLInputElement).checked;
        savePreferences();
        applyRowEffects();
        const waveformToggle = document.getElementById('pref-row-waveform') as HTMLInputElement | null;
        if (waveformToggle) waveformToggle.disabled = !preferences.rowEffects;
        renderList(tracks);
      });
      document.getElementById('pref-row-waveform')?.addEventListener('change', (event) => {
        preferences.rowWaveform = (event.currentTarget as HTMLInputElement).checked;
        savePreferences();
        renderList(tracks);
      });
      document.getElementById('pref-autoplay-on-select')?.addEventListener('change', (event) => {
        preferences.autoplayOnSelect = (event.currentTarget as HTMLInputElement).checked;
        savePreferences();
      });
      document.getElementById('pref-load-library-on-startup')?.addEventListener('change', (event) => {
        preferences.loadLibraryOnStartup = (event.currentTarget as HTMLInputElement).checked;
        savePreferences();
      });
      document.getElementById('pref-scan-progress-toasts')?.addEventListener('change', (event) => {
        preferences.scanProgressToasts = (event.currentTarget as HTMLInputElement).checked;
        savePreferences();
        syncProgressToastPreference();
        if (googleDriveImportBusy) {
          startGoogleDriveImportProgressPolling();
        }
      });
      document.getElementById('pref-default-list-density')?.addEventListener('change', (event) => {
        const value = (event.currentTarget as HTMLSelectElement).value === 'compact' ? 'compact' : 'comfortable';
        preferences.defaultListDensity = value;
        savePreferences();
        setListDensity(value);
      });
      const bindColumnPreference = (id: string, key: keyof Preferences) => {
        document.getElementById(id)?.addEventListener('change', (event) => {
          (preferences[key] as boolean) = (event.currentTarget as HTMLInputElement).checked;
          savePreferences();
          renderList(tracks);
        });
      };
      bindColumnPreference('pref-col-album', 'listShowAlbum');
      bindColumnPreference('pref-col-bitrate', 'listShowBitrate');
      bindColumnPreference('pref-col-bpm-source', 'listShowBpmSource');
      bindColumnPreference('pref-col-key', 'listShowKey');
      bindColumnPreference('pref-col-length', 'listShowLength');
      bindColumnPreference('pref-col-source-path', 'listShowSourcePath');
      document.getElementById('scan-profile-save-btn')?.addEventListener('click', () => {
        void submitScanProfileSettings();
      });
      document.getElementById('scan-profile-mode')?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void submitScanProfileSettings();
      });
      document.getElementById('scan-profile-mode')?.addEventListener('change', () => {
        void submitScanProfileSettings();
      });
      document.getElementById('spotify-save-test-btn')?.addEventListener('click', () => {
        void submitSpotifyCredentials('save');
      });
      document.getElementById('spotify-test-saved-btn')?.addEventListener('click', () => {
        void submitSpotifyCredentials('test-current');
      });
      document.getElementById('spotify-client-secret')?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void submitSpotifyCredentials('save');
      });
      document.getElementById('google-oauth-save-btn')?.addEventListener('click', () => {
        void submitGoogleOauthCredentials();
      });
      document.getElementById('google-client-id')?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void submitGoogleOauthCredentials();
      });
      document.getElementById('server-settings-save-btn')?.addEventListener('click', () => {
        void submitServerSettings();
      });
      document.getElementById('server-local-url')?.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void submitServerSettings();
      });
      document.getElementById('google-sign-in-btn')?.addEventListener('click', () => {
        void signInWithGoogle();
      });
      document.getElementById('google-sign-out-btn')?.addEventListener('click', () => {
        void logoutGoogleAuth();
      });
      document.getElementById('google-drive-import-btn')?.addEventListener('click', () => {
        void importGoogleDriveMetadata();
      });
      document.getElementById('google-drive-preview-btn')?.addEventListener('click', () => {
        void loadGoogleDriveFiles();
      });
      document.getElementById('google-drive-folder-picker-btn')?.addEventListener('click', () => {
        void openGoogleDriveFolderModal();
      });
      document.getElementById('google-drive-folder-search')?.addEventListener('input', (event) => {
        googleDriveFolderSearchQuery = String((event.currentTarget as HTMLInputElement | null)?.value ?? '');
        const search = googleDriveFolderSearchQuery.trim();
        const currentFolder = googleDriveFolderTrail[googleDriveFolderTrail.length - 1] ?? null;
        if (search) {
          void loadGoogleDriveFolders({
            search,
            trail: googleDriveFolderTrail,
          });
          return;
        }
        void loadGoogleDriveFolders({
          parentId: currentFolder?.id ?? '',
          trail: googleDriveFolderTrail,
        });
      });
      document.getElementById('google-drive-folder-back-btn')?.addEventListener('click', () => {
        if (!googleDriveFolderTrail.length) return;
        const nextTrail = googleDriveFolderTrail.slice(0, -1);
        const parentId = nextTrail[nextTrail.length - 1]?.id ?? '';
        void loadGoogleDriveFolders({
          parentId,
          trail: nextTrail,
        });
      });
      document.getElementById('cloud-folder-search')?.addEventListener('input', (event) => {
        const provider = cloudFolderBrowserProvider;
        if (!provider) return;
        cloudFolderSearchQuery = String((event.currentTarget as HTMLInputElement | null)?.value ?? '');
        const search = cloudFolderSearchQuery.trim();
        const currentFolder = currentCloudFolder();
        if (search) {
          void loadCloudFolderBrowser({
            provider,
            search,
            trail: cloudFolderTrail,
          });
          return;
        }
        void loadCloudFolderBrowser({
          provider,
          parentId: currentFolder?.id ?? '',
          trail: cloudFolderTrail,
        });
      });
      document.getElementById('cloud-folder-back-btn')?.addEventListener('click', () => {
        const provider = cloudFolderBrowserProvider;
        if (!provider || !cloudFolderTrail.length) return;
        const nextTrail = cloudFolderTrail.slice(0, -1);
        const parentId = nextTrail[nextTrail.length - 1]?.id ?? '';
        void loadCloudFolderBrowser({
          provider,
          parentId,
          trail: nextTrail,
        });
      });
      document.getElementById('cloud-folder-refresh-btn')?.addEventListener('click', () => {
        const provider = cloudFolderBrowserProvider;
        if (!provider) return;
        const current = currentCloudFolder();
        void loadCloudFolderBrowser({
          provider,
          parentId: current?.id ?? '',
          trail: cloudFolderTrail,
          search: cloudFolderSearchQuery.trim() || undefined,
        });
      });
      document.getElementById('cloud-folder-use-current-btn')?.addEventListener('click', () => {
        void importCloudFolderFromBrowser();
      });
      // Shift+drag selection on the folder list
      const gdriveFolderListEl = document.getElementById('google-drive-folder-list');
      gdriveFolderListEl?.addEventListener('mousedown', (e) => {
        if (!e.shiftKey || e.button !== 0) return;
        const el = (e.target as HTMLElement).closest('[data-drive-folder-id]') as HTMLElement | null;
        if (!el || (e.target as HTMLElement).closest('[data-drive-fav-id]')) return;
        const folderId = String(el.dataset.driveFolderId ?? '').trim();
        const folderName = String(el.dataset.driveFolderName ?? '').trim();
        if (!folderId) return;
        e.preventDefault();
        gdriveDragSelecting = true;
        gdriveDragProcessedIds.clear();
        gdriveDragProcessedIds.add(folderId);
        const isSelected = selectedGoogleDriveFolders.some((f) => f.id === folderId);
        gdriveDragSelectAction = isSelected ? 'remove' : 'add';
        if (gdriveDragSelectAction === 'add') {
          if (!isSelected) selectedGoogleDriveFolders.push({ id: folderId, name: folderName });
        } else {
          const idx = selectedGoogleDriveFolders.findIndex((f) => f.id === folderId);
          if (idx >= 0) selectedGoogleDriveFolders.splice(idx, 1);
        }
        renderGoogleDriveFolderPicker();
      });
      gdriveFolderListEl?.addEventListener('mouseover', (e) => {
        if (!gdriveDragSelecting) return;
        const el = (e.target as HTMLElement).closest('[data-drive-folder-id]') as HTMLElement | null;
        if (!el || (e.target as HTMLElement).closest('[data-drive-fav-id]')) return;
        const folderId = String(el.dataset.driveFolderId ?? '').trim();
        const folderName = String(el.dataset.driveFolderName ?? '').trim();
        if (!folderId || gdriveDragProcessedIds.has(folderId)) return;
        gdriveDragProcessedIds.add(folderId);
        const isSelected = selectedGoogleDriveFolders.some((f) => f.id === folderId);
        if (gdriveDragSelectAction === 'add' && !isSelected) {
          selectedGoogleDriveFolders.push({ id: folderId, name: folderName });
        } else if (gdriveDragSelectAction === 'remove' && isSelected) {
          const idx = selectedGoogleDriveFolders.findIndex((f) => f.id === folderId);
          if (idx >= 0) selectedGoogleDriveFolders.splice(idx, 1);
        } else {
          return;
        }
        // Update just this row's visual state without a full re-render
        el.classList.toggle('selected', gdriveDragSelectAction === 'add');
        const icon = el.querySelector('.google-drive-browser-row-icon');
        const trailing = el.querySelector('.google-drive-browser-row-trailing');
        if (icon) icon.textContent = gdriveDragSelectAction === 'add' ? '✓' : '📁';
        if (trailing) trailing.textContent = gdriveDragSelectAction === 'add' ? '✓' : '›';
        const useSelectedBtn = document.getElementById('google-drive-use-selected-btn') as HTMLButtonElement | null;
        if (useSelectedBtn) {
          useSelectedBtn.hidden = selectedGoogleDriveFolders.length === 0;
          useSelectedBtn.textContent = selectedGoogleDriveFolders.length === 1
            ? 'Use 1 Selected Folder'
            : `Use ${selectedGoogleDriveFolders.length} Selected Folders`;
        }
      });
      document.addEventListener('mouseup', () => {
        if (!gdriveDragSelecting) return;
        gdriveDragSelecting = false;
        gdriveDragProcessedIds.clear();
        gdriveDragGestureRowId = null;
        renderGoogleDriveFolderPicker();
        scanSourceMode = 'google_drive';
        updateScanDirectoryDisplay();
        syncAddMusicUi();
      });

      document.getElementById('google-drive-folder-use-current-btn')?.addEventListener('click', () => {
        const current = googleDriveFolderTrail[googleDriveFolderTrail.length - 1];
        if (!current) return;
        applySelectedGoogleDriveFolder(current.id, current.name);
      });
      document.getElementById('google-drive-use-selected-btn')?.addEventListener('click', () => {
        confirmGoogleDriveFolderSelection();
      });
      document.getElementById('google-drive-connect-btn')?.addEventListener('click', () => {
        if (googleSignedInUser() && !canUseGoogleDriveFeature()) {
          void openProUpgradePage();
          return;
        }
        void signInWithGoogle();
      });
      document.getElementById('dropbox-oauth-start-btn')?.addEventListener('click', () => {
        void startCloudSignIn('dropbox');
      });
      document.getElementById('dropbox-import-btn')?.addEventListener('click', () => {
        void chooseCloudMusicSource('dropbox');
      });
      document.getElementById('account-status-google-btn')?.addEventListener('click', () => {
        openGoogleAuthModal();
      });
      document.getElementById('reset-library-data-btn')?.addEventListener('click', async () => {
        const confirmed = window.confirm('Reset the current DJ Assist library data? This clears tracks, playlists, scan history, and watched folders from the app database.');
      if (!confirmed) return;
      const response = await fetch('/api/library/reset', { method: 'POST' });
      if (!response.ok) {
        showToast('Could not reset the library data.', 'error');
        return;
      }
      stopStreamingScanJob();
      activeScanJobId = null;
      activeScanStatus = 'idle';
      frozenTrackIdsDuringScan = null;
      pendingTrackDetailTimer && clearTimeout(pendingTrackDetailTimer);
      pendingTrackDetailTimer = null;
      trackDetailAbortController?.abort();
      tracks = [];
      sets = [];
      scanHistory = [];
        libraryOverview = null;
        watchFolders = [];
        activeTrackId = null;
        nowPlayingTrackId = null;
        selectedDetailTrackId = null;
        selectedTrackIds.clear();
        activeArtistScope = '';
        activeAlbumScope = '';
        activeQuickFilter = '';
        recentNewTrackIds = new Set();
        hasScanBaseline = false;
        preScanTrackIds = new Set();
        searchEl.value = '';
        bpmMinEl.value = '';
        bpmMaxEl.value = '';
        keyFilterEl.value = '';
        if (showOnlyNoBpmEl) showOnlyNoBpmEl.checked = false;
        if (showPendingGoogleDriveImportsEl) showPendingGoogleDriveImportsEl.checked = false;
        hideUnknownArtistsEl.checked = false;
        renderBrowseScope();
        renderQuickFilters();
        renderBulkToolbar();
        renderList(tracks);
        detailEl.innerHTML = scanAwareDetailEmptyMarkup();
        updateNowPlayingBar();
      await Promise.all([
        loadLibraryOverview(),
        loadWatchFolders(),
        loadScanHistory(),
      ]);
      setScanStatus('Idle');
      setScanProgress(0, 0, 'No scan in progress');
      resetScanLog();
      showToast('Library data reset.', 'success');
      });
    }

    function renderActivityPanel() {
      if (!isDebugFlavor || !activityPanel) return;
      const spotify = spotifyRuntimeSummary();
      const diagnostics = [
        { label: 'Database', ok: Boolean(runtimeHealth?.database_url_set), value: runtimeHealth?.database_path ?? 'Not configured' },
        { label: 'Python', ok: Boolean(runtimeHealth?.python_ok), value: runtimeHealth?.python_executable ?? runtimeHealth?.python ?? runtimeHealth?.python_error ?? 'Not available' },
        { label: 'Spotify', ok: Boolean(spotify?.configured), value: spotifyRuntimeLabel() },
        { label: 'Node', ok: true, value: runtimeHealth?.node ?? 'unknown' },
      ];
      activityPanel.innerHTML = `
        <div class="library-grid">
          <section class="library-card library-span">
            <div class="scan-log-head"><strong>Startup Diagnostics</strong></div>
            <div class="runtime-list">
              ${diagnostics.map((item) => `<div><strong>${esc(item.label)}</strong><span>${item.ok ? 'Ready' : 'Needs attention'} · ${esc(String(item.value ?? ''))}</span></div>`).join('')}
            </div>
          </section>
          <section class="library-card library-span">
            <div class="scan-log-head collapsible-log-title" id="activity-log-title" role="button" tabindex="0" aria-controls="activity-log-section-body"><strong>Backend Logs</strong></div>
            <div class="scan-preflight">Live backend activity appears here, including scan progress and server calls.</div>
            <div class="chips">
              <button type="button" class="chip nav-chip" id="refresh-activity-log-btn">Refresh Scan Log</button>
              <button type="button" class="chip nav-chip" id="copy-activity-log-btn">Copy Backend Logs (C)</button>
              <button type="button" class="chip nav-chip" id="activity-log-filter-all" aria-pressed="true">All Logs</button>
              <button type="button" class="chip nav-chip" id="activity-log-filter-bpm-missing" aria-pressed="false">BPM Failures Only</button>
              <button type="button" class="chip nav-chip" id="activity-open-collection-btn">Open Settings</button>
            </div>
            <div class="collapsible-log-section" id="activity-log-section-body">
              <div class="scan-progress-file bottom" id="scan-progress-file">No scan in progress</div>
              <div class="scan-log-head"><strong>Server Calls</strong></div>
              <div class="scan-history scan-server-call-list" id="activity-server-list">
                <div class="scan-log-entry info">No server calls yet.</div>
              </div>
              <div class="scan-log" id="activity-log-list">
                <div class="scan-log-entry info">No scan activity.</div>
              </div>
            </div>
          </section>
          <section class="library-card library-span">
            <div class="scan-log-head collapsible-log-title" id="frontend-log-title" role="button" tabindex="0" aria-controls="frontend-log-section-body"><strong>Frontend Logs</strong></div>
            <div class="scan-preflight" id="frontend-log-path">Loading renderer diagnostics…</div>
            <div class="chips">
              <button type="button" class="chip nav-chip" id="refresh-frontend-logs-btn">Refresh Frontend Logs</button>
              <button type="button" class="chip nav-chip" id="copy-frontend-logs-btn">Copy (C)</button>
            </div>
            <div class="collapsible-log-section" id="frontend-log-section-body">
              <div class="scan-log" id="frontend-log-list">
                <div class="scan-log-entry info">Loading frontend logs…</div>
              </div>
            </div>
          </section>
        </div>
      `;
      const loadClientLogFeed = async (options: { force?: boolean; silent?: boolean } = {}) => {
        const listEl = document.getElementById('frontend-log-list');
        const pathEl = document.getElementById('frontend-log-path');
        if (!listEl || !pathEl) return;
        if (frontendLogRefreshInFlight) return;
        frontendLogRefreshInFlight = true;
        const shouldShowLoading = options.silent !== true && !listEl.dataset.loaded;
        if (shouldShowLoading) {
          listEl.innerHTML = '<div class="scan-log-entry info">Loading frontend logs…</div>';
        }
        try {
        const response = await fetch('/api/logs/client?limit=300');
        if (!response.ok) {
          if (!listEl.dataset.loaded) {
            listEl.innerHTML = '<div class="scan-log-entry error">Could not load frontend logs.</div>';
          }
          pathEl.textContent = 'Renderer diagnostics unavailable.';
          return;
        }
        const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
        const pathText = String(payload.path ?? '').trim();
        const pathLabel = pathText ? `Renderer diagnostics file: ${pathText}` : 'Renderer diagnostics file unavailable.';
        if (pathLabel !== frontendLogPathLabel) {
          frontendLogPathLabel = pathLabel;
          pathEl.textContent = pathLabel;
        }
        const entries = Array.isArray(payload.entries) ? payload.entries as Record<string, unknown>[] : [];
        const signature = JSON.stringify(entries.map((entry) => [
          String(entry.timestamp ?? ''),
          String(entry.level ?? 'info'),
          String(entry.category ?? ''),
          String(entry.message ?? ''),
        ]));
        if (options.force || signature !== frontendLogSignature || !listEl.dataset.loaded) {
          frontendLogSignature = signature;
          renderFrontendLogEntries(listEl, entries);
          listEl.dataset.loaded = 'true';
        }
        } finally {
          frontendLogRefreshInFlight = false;
        }
      };
      document.getElementById('refresh-activity-log-btn')?.addEventListener('click', () => {
        flushPendingScanLogs();
      });
      document.getElementById('copy-activity-log-btn')?.addEventListener('click', () => {
        void copyActivityLogs();
      });
      document.getElementById('activity-log-filter-all')?.addEventListener('click', () => {
        setActivityLogFilter('all');
      });
      document.getElementById('activity-log-filter-bpm-missing')?.addEventListener('click', () => {
        setActivityLogFilter('bpm-missing');
      });
      const toggleBackendLogs = () => {
        const collapsed = !readCollapsedState(activityScanLogCollapsedKey, preferences.collapseScanLog);
        writeCollapsedState(activityScanLogCollapsedKey, collapsed);
        syncCollapsibleLogSection({
          bodyId: 'activity-log-section-body',
          controlId: 'activity-log-title',
          storageKey: activityScanLogCollapsedKey,
          fallbackCollapsed: preferences.collapseScanLog,
        });
      };
      const toggleFrontendLogs = () => {
        const collapsed = !readCollapsedState(frontendLogCollapsedKey, false);
        writeCollapsedState(frontendLogCollapsedKey, collapsed);
        syncCollapsibleLogSection({
          bodyId: 'frontend-log-section-body',
          controlId: 'frontend-log-title',
          storageKey: frontendLogCollapsedKey,
        });
        if (!collapsed) void loadClientLogFeed({ force: true, silent: true });
      };
      const toggleOnEnterOrSpace = (event: KeyboardEvent, toggle: () => void) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        toggle();
      };
      document.getElementById('activity-log-title')?.addEventListener('click', toggleBackendLogs);
      document.getElementById('activity-log-title')?.addEventListener('keydown', (event) => {
        toggleOnEnterOrSpace(event, toggleBackendLogs);
      });
      document.getElementById('activity-open-collection-btn')?.addEventListener('click', () => {
        openPanel('library');
      });
      syncActivityLogFilterUi();
      renderActivityLogEntries();
      document.getElementById('frontend-log-title')?.addEventListener('click', toggleFrontendLogs);
      document.getElementById('frontend-log-title')?.addEventListener('keydown', (event) => {
        toggleOnEnterOrSpace(event, toggleFrontendLogs);
      });
      document.getElementById('refresh-frontend-logs-btn')?.addEventListener('click', () => {
        void loadClientLogFeed({ force: true, silent: true });
      });
      document.getElementById('copy-frontend-logs-btn')?.addEventListener('click', () => {
        void copyFrontendLogs();
      });
      if (activityLogAutoRefreshTimer) clearInterval(activityLogAutoRefreshTimer);
      activityLogAutoRefreshTimer = setInterval(() => {
        flushPendingScanLogs();
        if (currentPanel === 'activity' && !readCollapsedState(frontendLogCollapsedKey, true)) {
          void loadClientLogFeed({ silent: true });
        }
      }, 3000);
      syncCollapsibleLogSection({
        bodyId: 'activity-log-section-body',
        controlId: 'activity-log-title',
        storageKey: activityScanLogCollapsedKey,
        fallbackCollapsed: true,
      });
      syncCollapsibleLogSection({
        bodyId: 'frontend-log-section-body',
        controlId: 'frontend-log-title',
        storageKey: frontendLogCollapsedKey,
        fallbackCollapsed: true,
      });
      renderServerCallSummary();
      flushPendingScanLogs();
      if (!readCollapsedState(frontendLogCollapsedKey, true)) {
        void loadClientLogFeed({ force: true, silent: false });
      }
    }

    async function loadScanHistory() {
      const res = await fetch('/api/scan');
      if (!res.ok) return;
      const payload = await res.json();
      scanHistory = payload.jobs ?? [];
      renderScanHistory();
    }

    function stopStreamingScanJob() {
      if (activeScanUnsubscribe) {
        activeScanUnsubscribe();
        activeScanUnsubscribe = null;
      }
    }

    async function subscribeToScanJob(jobId: string) {
      stopStreamingScanJob();
      let cancelled = false;
      activeScanUnsubscribe = () => { cancelled = true; };

      const res = await fetch(`/api/scan/${jobId}/stream`);
      if (!res.ok || !res.body) return;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const handleJobEvent = async (event: Record<string, unknown>) => {
        const type = String(event.event ?? '');
        if (type === 'job_state') {
          const summary = (event.summary as Record<string, unknown> | null) ?? null;
          const status = String(event.status ?? 'running');
          activeScanStatus = String(event.status ?? 'running');
          ensureBackgroundRefreshLoop();
          syncAddMusicUi();
          setScanStatus(status, ['failed', 'cancelled'].includes(status) ? 'error' : status === 'completed' ? 'success' : 'running');
          setScanProgress(Number(event.current ?? 0), Number(event.total ?? 0), String(event.current_file ?? event.directory ?? ''));
          if (status === 'queued' || status === 'running') {
            maybeShowLocalScanProgressToast(
              Number(event.current ?? 0),
              Number(event.total ?? 0),
              String(event.current_file ?? event.directory ?? ''),
            );
          }
          setScanSummary(summary, { createdAt: scanHistory.find((job) => job.id === jobId)?.createdAt ?? null });
          if (['completed', 'failed', 'cancelled'].includes(status)) {
            frozenTrackIdsDuringScan = null;
            syncAddMusicUi();
            await loadScanHistory();
            if (status === 'completed') {
              const completionMessage = scanCompletionMessage(summary);
              setScanStatus('Scan complete', 'success');
              scanPreflightEl.textContent = completionMessage;
              appendScanLog(completionMessage, 'success', {
                category: 'scan',
                summary,
              }, { eventType: 'scan_completed' });
              await loadTracks(searchEl.value.trim());
              await loadLibraryOverview();
              updateRecentNewTrackIdsFromTracks(tracks);
              const newCount = recentNewTrackIds.size;
              showToast(
                newCount
                  ? `${completionMessage.slice(0, -1)}, ${newCount} new.`
                  : completionMessage,
                'success',
                newCount ? {
                  label: 'View New Tracks',
                  onClick: () => {
                    openPanel('track');
                    setActiveQuickFilter('new');
                  },
                } : undefined,
              );
              triggerMissingArtworkAfterScan(jobId);
              showProgressToast(
                'local-scan-progress',
                newCount
                  ? `${completionMessage.slice(0, -1)}, ${newCount} new.`
                  : completionMessage,
                'success',
                true,
              );
            } else if (status === 'cancelled') {
              showToast('Scan stopped.', 'warning');
              showProgressToast('local-scan-progress', 'Scan stopped.', 'warning', true);
            } else if (status === 'failed') {
              showToast('Scan failed.', 'error');
              showProgressToast('local-scan-progress', 'Scan failed.', 'error', true);
            }
          }
          return;
        }

        if (type === 'log') {
          if (Boolean(event.replay)) return;
          const rawLevel = String(event.level ?? 'info');
          const level = (rawLevel === 'error' || rawLevel === 'warning' || rawLevel === 'success' ? rawLevel : 'info') as 'info' | 'warning' | 'error' | 'success';
          const message = String(event.message ?? '');
          if (
            !shouldShowSpotifyArtFallbackHint
            && message === 'Spotify disabled, but fallback artwork providers remain available.'
          ) {
            return;
          }
          appendScanLog(message, level, undefined, {
            timestamp: typeof event.created_at === 'string' ? event.created_at : undefined,
            eventType: typeof event.eventType === 'string' ? event.eventType : undefined,
          });
          return;
        }

        if (type === 'track_start') {
          setScanProgress(Number(event.current ?? 0), Number(event.total ?? 0), String(event.file ?? event.path ?? 'Scanning…'));
          maybeShowLocalScanProgressToast(
            Number(event.current ?? 0),
            Number(event.total ?? 0),
            String(event.file ?? event.path ?? 'Scanning…'),
          );
          return;
        }

        if (type === 'track_complete') {
          const status = String(event.status ?? '');
          const reason = String(event.reason ?? '');
          const label = String(event.file ?? event.path ?? 'Track');
          setScanProgress(Number(event.current ?? 0), Number(event.total ?? 0), `${label} · ${status}`);
          maybeShowLocalScanProgressToast(
            Number(event.current ?? 0),
            Number(event.total ?? 0),
            `${label} · ${status || reason || 'done'}`,
          );
          queueDbRefresh(200, 'light');
          return;
        }

        if (type === 'scan_failed') {
          activeScanStatus = 'failed';
          frozenTrackIdsDuringScan = null;
          ensureBackgroundRefreshLoop();
          syncAddMusicUi();
          setScanStatus('failed', 'error');
          appendScanLog(String(event.error ?? 'Scan failed'), 'error');
          showToast('Scan failed.', 'error');
          showProgressToast('local-scan-progress', `Scan failed: ${String(event.error ?? 'Unknown error')}`, 'error', true);
          await loadScanHistory();
        }
      };

      while (!cancelled) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIndex = buffer.indexOf('\n');
        while (newlineIndex !== -1) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (line) {
            try {
              await handleJobEvent(JSON.parse(line) as Record<string, unknown>);
            } catch {
              // Ignore malformed stream lines.
            }
          }
          newlineIndex = buffer.indexOf('\n');
        }
      }
    }

    async function loadScanJob(jobId: string, reconnect = false) {
      const res = await fetch(`/api/scan/${jobId}`);
      if (!res.ok) return;
      const payload = await res.json();
      const job = payload.job as Record<string, unknown>;
      activeScanJobId = String(job.id);
      activeScanStatus = String(job.status ?? 'idle');
      if (['queued', 'running'].includes(activeScanStatus) && !frozenTrackIdsDuringScan) {
        frozenTrackIdsDuringScan = [...tracks]
          .sort(compareTracks)
          .map((track) => Number(track.id))
          .filter((id) => Number.isFinite(id));
      } else if (!['queued', 'running'].includes(activeScanStatus)) {
        frozenTrackIdsDuringScan = null;
      }
      ensureBackgroundRefreshLoop();
      syncAddMusicUi();
      if (typeof job.directory === 'string' && job.directory) {
        scanDirectoryEl.value = job.directory;
        updateScanDirectoryDisplay();
        pushRecentDirectory(job.directory);
      }
      setScanStatus(String(job.status ?? 'idle'), ['failed', 'cancelled'].includes(String(job.status ?? '')) ? 'error' : String(job.status ?? '') === 'completed' ? 'success' : 'running');
      setScanProgress(Number(job.processedFiles ?? 0), Number(job.totalFiles ?? 0), String(job.currentFile ?? job.directory ?? ''));
      setScanSummary(job.summary as Record<string, unknown>, job);
      const validation = (job.validation as Record<string, unknown> | null) ?? null;
      if (validation && typeof validation.audio_file_count !== 'undefined') {
        scanPreflightEl.textContent = `Supported audio files: ${validation.audio_file_count ?? 0}${validation.empty ? ' · directory looks empty' : ''}`;
      } else {
        scanPreflightEl.textContent = 'Music folder ready.';
      }
      resetScanLog();
      for (const log of ((job.logs ?? []) as Record<string, unknown>[]).slice().reverse()) {
        const level = String(log.level ?? 'info') as 'info' | 'warning' | 'error' | 'success';
        appendScanLog(String(log.message ?? ''), level, undefined, {
          timestamp: typeof log.created_at === 'string'
            ? log.created_at
            : typeof log.createdAt === 'string'
              ? log.createdAt
              : undefined,
          eventType: typeof log.eventType === 'string'
            ? log.eventType
            : typeof log.event_type === 'string'
              ? log.event_type
              : undefined,
        });
      }
      renderScanHistory();
      if (reconnect && ['queued', 'running'].includes(String(job.status ?? ''))) {
        await subscribeToScanJob(jobId);
      }
    }

    async function preflightDirectory(directory: string) {
      if (!directory.trim()) {
        scanPreflightEl.textContent = 'Choose a music folder to check.';
        return;
      }
      const res = await fetch(`/api/scan/validate?directory=${encodeURIComponent(directory)}`);
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const raw = String(payload.error ?? 'Folder check failed');
        const lower = raw.toLowerCase();
        let friendly = raw;
        if (lower.includes('permission') || lower.includes('eacces') || lower.includes('eperm')) {
          friendly = 'Folder access was denied. Give DJ Assist permission to read that location in macOS Privacy & Security.';
        } else if (lower.includes('not found') || lower.includes('enoent')) {
          friendly = 'That folder could not be found. Choose an existing music folder.';
        } else if (lower.includes('not a directory')) {
          friendly = 'The selected path is not a folder. Choose a music folder instead.';
        }
        scanPreflightEl.textContent = friendly;
        return;
      }
      const validation = payload.validation ?? {};
      scanPreflightEl.textContent = `Supported audio files: ${validation.audio_file_count ?? 0}${validation.empty ? ' · directory looks empty' : ''}`;
    }

    async function runLocalFolderScan(directory: string) {
      activeScanStatus = 'queued';
      setScanProgressSource('Local scan');
      selectedSourceIndicatorVisible = false;
      syncSelectedSourceIndicator();
      syncAddMusicUi();
      localScanToastLastAt = 0;
      localScanToastLastPercentBucket = -1;
      localScanToastLastLabel = '';
      frozenTrackIdsDuringScan = tracks.length
        ? [...tracks]
            .sort(compareTracks)
            .map((track) => Number(track.id))
            .filter((id) => Number.isFinite(id))
        : null;
      preScanTrackIds = new Set(tracks.map((track) => Number(track.id)).filter((id) => Number.isFinite(id)));
      hasScanBaseline = tracks.length > 0;
      ensureBackgroundRefreshLoop();
      setScanProgressSource('Local scan');
      setScanStatus('Scanning collection…', 'running');
      setScanProgress(0, 0, directory);
      showProgressToast('local-scan-progress', `Scanning collection · ${directory}`, 'info', false);
      warningBanner.style.display = 'none';
      resetScanLog();
      appendScanLog(`Starting scan for ${directory}`);

      try {
        localStorage.setItem(scanDirectoryKey, directory);
      } catch {
        // ignore localStorage failures
      }
      pushRecentDirectory(directory);

      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          directory,
          fetchAlbumArt: true,
          fastScan: false,
          autoDoubleBpm: true,
          verbose: false,
          rescanMode: 'smart',
        }),
      });

      if (!res.ok) {
        frozenTrackIdsDuringScan = null;
        const detail = await res.text();
        appendScanLog(`Scan request failed: ${detail.slice(0, 200)}`, 'error');
        throw new Error(detail || 'Scan request failed');
      }

      const payload = await res.json();
      const job = payload.job as Record<string, unknown>;
      activeScanJobId = String(job.id);
      activeScanStatus = String(job.status ?? 'queued');
      ensureBackgroundRefreshLoop();
      syncAddMusicUi();
      appendScanLog(`Scan job created: ${activeScanJobId}`, 'info');
      showToast('Scan started.', 'success');
      await loadScanHistory();
      await loadScanJob(activeScanJobId, true);
    }

    // ── Scanning ──────────────────────────────────────────────────────────────
    async function triggerScan() {
      if (scanCancelInFlight || isLocalScanActive() || googleDriveImportBusy || folderSyncBusy || activeCloudImportProvider != null) {
        await cancelActiveScanOrImport();
        return;
      }
      if (scanSourceMode === 'google_drive') {
        if (!googleSignedInUser()) {
          setScanStatus('Sign in with Google first', 'error');
          setScanProgress(0, 0, 'Google Drive access required');
          showToast('Sign in with Google before importing Drive tracks.', 'warning');
          openGoogleAuthModal();
          return;
        }
        if (!canUseGoogleDriveFeature()) {
          setScanStatus('Google Drive unavailable', 'error');
          setScanProgress(0, 0, googleDriveFeatureStatusLabel());
          showToast(googleDriveFeatureStatusLabel(), 'warning');
          openGoogleAuthModal();
          return;
        }
        await importGoogleDriveMetadata();
        return;
      }
      const directory = scanDirectoryEl.value.trim();
      if (!directory) {
        setScanStatus('Choose a music source', 'error');
        setScanProgress(0, 0, 'Choose a music source');
        showToast('Choose a music source first.', 'warning');
        return;
      }
      try {
        await runLocalFolderScan(directory);
      } catch (error) {
        activeScanStatus = 'failed';
        frozenTrackIdsDuringScan = null;
        ensureBackgroundRefreshLoop();
        syncAddMusicUi();
        setScanStatus('Scan failed', 'error');
        setScanProgress(0, 0, 'Scan failed');
        appendScanLog(error instanceof Error ? error.message : String(error), 'error');
        showToast('Scan failed.', 'error');
        warningBanner.style.display = 'block';
        warningBanner.innerHTML = `<strong>Scan failed:</strong> ${esc(error instanceof Error ? error.message : String(error))}`;
      }
    }

    async function syncFoldersFromSongsPane() {
      if (folderSyncBusy || isScanActionBusy()) return;
      const targets = collectSongsPaneSyncTargets(visibleTracksOrdered());
      const allowedTargets: SyncFolderTarget[] = [];
      const skippedSources: string[] = [];

      if (targets.local.length) {
        allowedTargets.push(...targets.local);
      }
      if (targets.google_drive.length) {
        if (googleSignedInUser() && canUseGoogleDriveFeature()) {
          allowedTargets.push(...targets.google_drive);
        } else {
          skippedSources.push('Google Drive');
        }
      }
      if (targets.dropbox.length) {
        if (cloudProviderRuntimeSummary('dropbox')?.connected) {
          allowedTargets.push(...targets.dropbox);
        } else {
          skippedSources.push('Dropbox');
        }
      }

      if (!allowedTargets.length) {
        const skippedLabel = skippedSources.length ? `${skippedSources.join(', ')} not authenticated` : 'No synced folders found';
        setScanStatus('Nothing to sync', 'error');
        showToast(skippedLabel, 'warning');
        return;
      }

      folderSyncBusy = true;
      syncAddMusicUi();
      setScanProgressSource('Folder sync');
      setScanStatus('Syncing folders…', 'running');
      setScanProgress(0, allowedTargets.length, 'Syncing folders…');
      showToast(`Syncing ${allowedTargets.length} folder${allowedTargets.length === 1 ? '' : 's'} from the songs pane.`, 'info');
      try {
        const localTargets = allowedTargets.filter((target): target is SyncFolderTarget & { kind: 'local'; directory: string } => target.kind === 'local' && Boolean(target.directory));
        const googleTargets = allowedTargets.filter((target): target is SyncFolderTarget & { kind: 'google_drive'; folderId: string; folderName: string } => target.kind === 'google_drive' && Boolean(target.folderId));
        const dropboxTargets = allowedTargets.filter((target): target is SyncFolderTarget & { kind: 'dropbox'; folderId: string; folderName: string } => target.kind === 'dropbox' && Boolean(target.folderId));

        for (const target of localTargets) {
          setScanProgressSource('Local scan');
          setScanStatus(`Syncing local folder…`, 'running');
          await runLocalFolderScan(target.directory);
        }
        if (googleTargets.length) {
          setScanProgressSource('Google Drive import');
          setScanStatus('Syncing Google Drive folders…', 'running');
          await importGoogleDriveMetadata({
            folders: googleTargets.map((target) => ({ id: target.folderId, name: target.folderName })),
          });
        }
        if (dropboxTargets.length) {
          setScanProgressSource('Dropbox import');
          setScanStatus('Syncing Dropbox folders…', 'running');
          await importCloudLibrary('dropbox', {
            folders: dropboxTargets.map((target) => ({ id: target.folderId, name: target.folderName })),
          });
        }
        if (skippedSources.length) {
          showToast(`${skippedSources.join(', ')} not authenticated. Skipped.`, 'warning');
        }
        await Promise.all([
          loadTracks(searchEl.value.trim()),
          loadLibraryOverview(),
        ]);
        setScanStatus('Folder sync complete', 'success');
        showToast('Folder sync complete.', 'success');
      } catch (error) {
        setScanStatus('Folder sync failed', 'error');
        showToast(error instanceof Error ? error.message : String(error), 'error');
      } finally {
        folderSyncBusy = false;
        syncAddMusicUi();
      }
    }

    // ── Track loading ─────────────────────────────────────────────────────────
    async function loadTracks(query = '', options: { autoplayHighlighted?: boolean } = {}) {
      const { autoplayHighlighted = false } = options;
      const params = new URLSearchParams();
      if (query) params.set('query', query);
      if (bpmMinEl.value) params.set('bpm_min', bpmMinEl.value);
      if (bpmMaxEl.value) params.set('bpm_max', bpmMaxEl.value);
      // The key filter is applied client-side (matchesKeyFilter), which also
      // understands Camelot "8A+" (compatible keys) and musical notation.
      const res = await fetch(`/api/tracks?${params.toString()}`);
      const response = await res.json().catch(() => null) as Record<string, unknown> | null;
      if (!res.ok) {
        const message = String(response?.error ?? `Track refresh failed (${res.status})`);
        warningBanner.style.display = 'block';
        warningBanner.innerHTML = `<strong>Settings refresh failed:</strong> ${esc(message.slice(0, 400))}`;
        appendScanLog(`Settings refresh failed: ${message.slice(0, 200)}`, 'error');
        return;
      }
      if (!response || typeof response !== 'object') {
        const message = 'Track refresh returned an invalid response.';
        warningBanner.style.display = 'block';
        warningBanner.innerHTML = `<strong>Settings refresh failed:</strong> ${esc(message)}`;
        appendScanLog(`Settings refresh failed: ${message}`, 'error');
        return;
      }
      tracks = Array.isArray(response.tracks) ? response.tracks as Record<string, unknown>[] : [];
      updateDuplicateTrackIdsFromTracks(tracks);
      refreshMetadataSuggestionLists();
      updateRecentNewTrackIdsFromTracks(tracks);
      syncGoogleDriveImportProgressUi();
      for (const id of [...selectedTrackIds]) {
        if (!tracks.some((track) => Number(track.id) === id)) selectedTrackIds.delete(id);
      }
      const debug = (response.debug && typeof response.debug === 'object') ? response.debug as Record<string, unknown> : {};
      const missingEnv = Array.isArray(debug.spotify_missing)
        ? debug.spotify_missing.filter((value): value is string => typeof value === 'string')
        : [];
      if (!missingEnv.length && warningBanner.textContent?.includes('Missing setup:')) {
        warningBanner.style.display = 'none';
      }
      if (response.genre_backfill_running === true) {
        // Genres are being read from file tags; reload once they are stored.
        if (genreBackfillReloadTimer) clearTimeout(genreBackfillReloadTimer);
        genreBackfillReloadTimer = setTimeout(() => {
          genreBackfillReloadTimer = null;
          void loadTracks(searchEl.value.trim());
        }, 4000);
      }
      if (preferences.genreLookup && !genreLookupActive() && Date.now() - genreLookupCheckedAt > 60_000
        && tracks.some((track) => track.genre_lookup == null && !trackGenreLabel(track))) {
        genreLookupCheckedAt = Date.now();
        void maybeStartGenreLookup(true);
      }
      renderList(tracks);
      renderBulkToolbar();
      renderQuickFilters();
      if (!hasOpenModal()) {
        const visible = visibleTracksOrdered();
        if (autoplayHighlighted && visible.length) {
          const highlighted = activeTrackId != null
            ? visible.find((track) => Number(track.id) === activeTrackId) ?? null
            : null;
          const target = highlighted ?? visible[0] ?? null;
          if (target) {
            setKeyboardPane('list');
            void selectTrack(String(target.id), true, true);
            return;
          }
        }
        if (tracks.length && activeTrackId == null) {
          let storedId: number | null = null;
          try { storedId = Number(sessionStorage.getItem(activeTrackKey) || 0) || null; } catch { /* ignore */ }
          const preferred = storedId ? tracks.find((t) => t.id === storedId) ?? null : null;
          setKeyboardPane('list');
          void selectTrack(String((preferred ?? visible[0] ?? tracks[0]).id), false, true);
          return;
        }
        ensureActiveTrackSelection();
      }
    }

    function applyTrackSelection(id: string, ensureVisible = false, flash = false) {
      if (autoArtFetchTimer) { clearTimeout(autoArtFetchTimer); autoArtFetchTimer = null; }
      if (selectionFlashTimer) {
        clearTimeout(selectionFlashTimer);
        selectionFlashTimer = null;
      }
      activeTrackId = Number(id);
      nowPlayingTrackId = activeTrackId;
      selectionFlashTrackId = flash ? activeTrackId : null;
      try { sessionStorage.setItem(activeTrackKey, String(activeTrackId)); } catch { /* ignore */ }
      if (currentPanel !== 'track') {
        openPanel('track');
      }
      renderList(tracks);
      if (ensureVisible) {
        requestAnimationFrame(() => {
          listEl.querySelector<HTMLElement>(`.row[data-id="${activeTrackId}"]`)?.scrollIntoView({ block: 'nearest' });
        });
      }
      if (flash) {
        selectionFlashTimer = setTimeout(() => {
          selectionFlashTimer = null;
          selectionFlashTrackId = null;
          renderList(tracks);
        }, 850);
      }
    }

    function preserveHighlightedTrack(trackId: number, options: { ensureVisible?: boolean; focusList?: boolean } = {}) {
      const { ensureVisible = true, focusList = false } = options;
      if (!tracks.some((track) => Number(track.id) === trackId)) return;
      applyTrackSelection(String(trackId), ensureVisible);
      syncActiveTrackRowHighlight();
      if (focusList) setKeyboardPane('list', { focus: true });
    }

    async function loadTrackDetail(id: string, autoPlay = false) {
      const requestedTrackId = Number(id);
      const requestToken = ++trackDetailRequestToken;
      logPlaybackDebug(`Track detail request started for track ${requestedTrackId}`, 'info', {
        trackId: requestedTrackId,
        autoPlay,
        requestToken,
        activeTrackId,
      });
      trackDetailAbortController?.abort();
      const abortController = new AbortController();
      trackDetailAbortController = abortController;
      const existingAudio = document.getElementById('local-audio') as HTMLAudioElement | null;
      const shouldPreserveAudio = Boolean(
        existingAudio && String(existingAudio.dataset.trackId ?? '') === String(requestedTrackId),
      );
      const audioSnapshot = shouldPreserveAudio
        ? {
            currentTime: Number(existingAudio?.currentTime ?? 0),
            muted: Boolean(existingAudio?.muted),
            volume: Number(existingAudio?.volume ?? 1),
            playbackRate: Number(existingAudio?.playbackRate ?? 1),
            wasPlaying: Boolean(existingAudio && !existingAudio.paused && !existingAudio.ended),
          }
        : null;
      if (!setsLoaded) {
        try {
          await loadSets();
        } catch {
          // Best effort only; the detail pane can still render without sets.
        }
      }
      const params = new URLSearchParams({ intent: nextTracksIntent });
      let payload: Record<string, unknown>;
      try {
        const res = await fetch(`/api/tracks/${id}?${params.toString()}`, { signal: abortController.signal });
        payload = await res.json();
        logPlaybackDebug(`Track detail response received for track ${requestedTrackId}`, 'info', {
          trackId: requestedTrackId,
          autoPlay,
          requestToken,
          status: res.status,
          ok: res.ok,
          contentType: res.headers.get('content-type'),
          responseKeys: payload && typeof payload === 'object' ? Object.keys(payload).slice(0, 20) : [],
        });
      } catch (error) {
        if (abortController.signal.aborted) return;
        logPlaybackDebug(`Track detail request failed for track ${requestedTrackId}`, 'error', {
          trackId: requestedTrackId,
          autoPlay,
          requestToken,
          error: error instanceof Error ? error.message : String(error),
        });
        showToast(error instanceof Error ? error.message : 'Could not load track details.', 'error');
        return;
      }
      if (requestToken !== trackDetailRequestToken || activeTrackId !== requestedTrackId) {
        logPlaybackDebug(`Track detail response ignored for track ${requestedTrackId}`, 'warning', {
          trackId: requestedTrackId,
          autoPlay,
          requestToken,
          latestRequestToken: trackDetailRequestToken,
          activeTrackId,
        });
        return;
      }
      if (trackDetailAbortController === abortController) {
        trackDetailAbortController = null;
      }
      selectedDetailTrackId = requestedTrackId;
      logPlaybackDebug(`Track detail render started for track ${requestedTrackId}`, 'info', {
        trackId: requestedTrackId,
        autoPlay,
        hasAudioSnapshot: Boolean(audioSnapshot),
      });
      renderDetail(payload);
      let restoredPlayback = false;
      if (audioSnapshot) {
        const restoredAudio = document.getElementById('local-audio') as HTMLAudioElement | null;
        if (restoredAudio && String(restoredAudio.dataset.trackId ?? '') === String(requestedTrackId)) {
          restoredAudio.muted = audioSnapshot.muted;
          restoredAudio.volume = audioSnapshot.volume;
          restoredAudio.playbackRate = audioSnapshot.playbackRate;
          const sameElement = existingAudio === restoredAudio;
          const restorePlayback = async () => {
            // The pane kept the playing element: nothing to hand off or seek.
            if (sameElement) {
              if ((autoPlay || audioSnapshot!.wasPlaying) && restoredAudio.paused) {
                try { await restoredAudio.play(); restoredPlayback = true; } catch { /* keep current state */ }
              } else {
                restoredPlayback = !restoredAudio.paused;
              }
              syncMuteButton(restoredAudio);
              updateNowPlayingBar(restoredAudio);
              return;
            }
            try {
              // Hand off at the replaced element's live position so the pane
              // swap is inaudible; fall back to the request-time snapshot if
              // the old element is gone or already finished.
              const liveTime = existingAudio
                && existingAudio !== restoredAudio
                && !existingAudio.ended
                && Number.isFinite(existingAudio.currentTime)
                ? existingAudio.currentTime
                : audioSnapshot!.currentTime;
              if (Number.isFinite(liveTime) && liveTime > 0) {
                restoredAudio.currentTime = liveTime;
              }
            } catch {
              // Ignore transient seek failures while the media element settles.
            }
            if (autoPlay || audioSnapshot!.wasPlaying) {
              try {
                await restoredAudio.play();
                // The replaced element is detached by the pane swap, but a
                // detached media element keeps playing — stop it as soon as
                // this element takes over so the track is not heard twice.
                if (existingAudio && existingAudio !== restoredAudio && !existingAudio.paused) {
                  try { existingAudio.pause(); } catch { /* best-effort */ }
                }
                restoredPlayback = true;
                logPlaybackDebug(`Track detail playback restored for track ${requestedTrackId}`, 'success', {
                  trackId: requestedTrackId,
                  autoPlay,
                });
              } catch {
                logPlaybackDebug(`Track detail playback restore blocked for track ${requestedTrackId}`, 'warning', {
                  trackId: requestedTrackId,
                  autoPlay,
                });
                // Best effort only; if playback is blocked, keep the re-rendered
                // detail pane without interrupting the user's existing state.
              }
            }
            syncMuteButton(restoredAudio);
            updateNowPlayingBar(restoredAudio);
          };
          if (restoredAudio.readyState >= 1) {
            void restorePlayback();
          } else {
            restoredAudio.addEventListener('loadedmetadata', () => {
              void restorePlayback();
            }, { once: true });
          }
        }
      }
      updateNowPlayingBar();
      if (autoPlay && !restoredPlayback) {
        const localAudio = document.getElementById('local-audio') as HTMLAudioElement | null;
        logPlaybackDebug(`Track detail autoplay fallback for track ${requestedTrackId}`, 'info', {
          trackId: requestedTrackId,
          hasAudio: Boolean(localAudio),
          readyState: Number(localAudio?.readyState ?? 0),
          networkState: Number(localAudio?.networkState ?? 0),
        });
        localAudio?.play().catch(() => {});
      }

      // Auto-fetch art for tracks that don't have it yet.
      // Waits 1.5 s so rapid browsing doesn't trigger unnecessary analysis.
      const detailTrack = payload.track && typeof payload.track === 'object'
        ? payload.track as Record<string, unknown>
        : null;
      if (detailTrack && !detailTrack.album_art_url && Number(detailTrack.id) === requestedTrackId) {
        if (autoArtFetchTimer) clearTimeout(autoArtFetchTimer);
        autoArtFetchTimer = setTimeout(async () => {
          autoArtFetchTimer = null;
          if (activeTrackId !== requestedTrackId) return;
          try {
            await reanalyzeArtForTrack(requestedTrackId, { force: false, reloadDetail: false });
          } catch {
            // Best-effort — don't surface errors from automatic background fetches.
          }
        }, 1500);
      }
    }

    function scheduleTrackDetailLoad(id: string, autoPlay = false, delayMs = 0) {
      if (pendingTrackDetailTimer) {
        clearTimeout(pendingTrackDetailTimer);
        pendingTrackDetailTimer = null;
      }
      if (delayMs <= 0) {
        void loadTrackDetail(id, autoPlay);
        return;
      }
      pendingTrackDetailTimer = setTimeout(() => {
        pendingTrackDetailTimer = null;
        void loadTrackDetail(id, autoPlay);
      }, delayMs);
    }

    async function selectTrack(id: string, autoPlay = false, ensureVisible = false, detailDelayMs = 0, options?: { flash?: boolean }) {
      logPlaybackDebug(`Track selection requested for track ${id}`, 'info', {
        trackId: Number(id),
        autoPlay,
        ensureVisible,
        detailDelayMs,
        flash: Boolean(options?.flash),
        activeTrackId,
      });
      applyTrackSelection(id, ensureVisible, Boolean(options?.flash));
      if (autoPlay) {
        void primeAndPlayTrack(Number(id));
      }
      scheduleTrackDetailLoad(id, autoPlay, detailDelayMs);
    }

    function playHighlightedTrackImmediately() {
      if (activeTrackId == null) return;
      const activeId = String(activeTrackId);
      const audio = document.getElementById('local-audio') as HTMLAudioElement | null;
      const audioMatchesSelection = String(audio?.dataset.trackId ?? '') === activeId;
      if (selectedDetailTrackId !== activeTrackId || !audio || !audioMatchesSelection) {
        void selectTrack(activeId, true, true, 0);
        return;
      }
      audio.play().catch(() => {});
    }

    // ── Track list right-click ───────────────────────────────────────────────
    // One delegated handler: rows are rebuilt often, so per-row listeners were
    // missed. Right-click works on any row, selected or not.
    listEl.addEventListener('mousedown', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('.row[data-id]');
      if (!row || !(event.button === 2 || (event.button === 0 && event.ctrlKey))) return;
      // A right-press on a draggable row can start a drag and swallow the menu.
      row.draggable = false;
      const restore = () => { row.draggable = true; };
      document.addEventListener('mouseup', () => setTimeout(restore, 0), { once: true });
      setTimeout(restore, 1500);
    }, true);
    // Hover light: the CSS glow follows the pointer along the row it is over.
    listEl.addEventListener('mousemove', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('.row');
      if (row) row.style.setProperty('--mx', `${event.clientX - row.getBoundingClientRect().left}px`);
    }, { passive: true });
    listEl.addEventListener('contextmenu', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('.row[data-id]');
      if (!row) return;
      const trackId = Number(row.dataset.id);
      if (!Number.isFinite(trackId) || !trackById(trackId)) return;
      event.preventDefault();
      openTrackContextMenu(trackId, event.clientX, event.clientY, row);
    });

    // ── Quick actions and waveform seek ──────────────────────────────────────
    // Capture phase so these never trigger the row's own "select track" click.
    listEl.addEventListener('click', (event) => {
      const target = event.target as Element;
      const wave = target.closest<HTMLCanvasElement>('.row-wave');
      if (wave) {
        event.stopPropagation();
        const audio = localAudioElement();
        if (audio && audio.duration > 0 && String(audio.dataset.trackId ?? '') === String(activeTrackId)) {
          const rect = wave.getBoundingClientRect();
          audio.currentTime = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * audio.duration;
          rowWaveLastRatio = -1;
          scheduleRowWave();
        }
        return;
      }
      const button = target.closest<HTMLButtonElement>('.row-action');
      if (!button) return;
      event.stopPropagation();
      event.preventDefault();
      const row = button.closest<HTMLElement>('.row[data-id]');
      const trackId = Number(row?.dataset.id);
      if (!row || !Number.isFinite(trackId)) return;
      const rect = button.getBoundingClientRect();
      switch (button.dataset.action) {
        case 'play': void selectTrack(String(trackId), true); break;
        case 'preview': void previewTrack(trackId); break;
        case 'add': openContextMenu({ x: rect.left, y: rect.bottom + 4, returnFocusTo: button, items: playlistSubmenu([trackId]) }); break;
        case 'more': openTrackContextMenu(trackId, rect.left, rect.bottom + 4, button); break;
      }
    }, true);
    // Media events do not bubble: listen in the capture phase to animate the ribbon while playing.
    document.addEventListener('play', (event) => {
      if ((event.target as HTMLElement | null)?.id === 'local-audio') scheduleRowWave();
    }, true);
    document.addEventListener('seeked', (event) => {
      if ((event.target as HTMLElement | null)?.id === 'local-audio') { rowWaveLastRatio = -1; scheduleRowWave(); }
    }, true);
    applyRowEffects();

    // ── Keyboard playback toggle ─────────────────────────────────────────────
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (isContextMenuOpen()) {
          closeContextMenu({ restoreFocus: true });
          return;
        }
        if (isCamelotWheelOpen()) {
          closeCamelotWheel();
          return;
        }
        if (currentPreviewTrackId() != null) {
          stopPreview();
          return;
        }
        if (tapBpmModal?.classList.contains('open')) {
          closeModal(tapBpmModal);
          returnToSongsPane();
          return;
        }
        if (deleteTrackModal?.classList.contains('open')) {
          closeDeleteTracksModal();
          return;
        }
        if (quitAppModal?.classList.contains('open')) {
          void closeQuitAppModal();
          return;
        }
        if (editMetadataModal?.classList.contains('open')) {
          closeModal(editMetadataModal);
          return;
        }
        if (newSetModal?.classList.contains('open')) {
          closeModal(newSetModal);
          return;
        }
        if (commandPaletteModal?.classList.contains('open')) {
          closeModal(commandPaletteModal);
          return;
        }
        if (shortcutsModal?.classList.contains('open')) {
          closeModal(shortcutsModal);
          return;
        }
        if (coverModal.classList.contains('open')) {
          closeModal(coverModal);
          return;
        }
        if (vpnWarningModal?.classList.contains('open')) {
          stopGoogleSignInPoll();
          closeModal(vpnWarningModal);
          return;
        }
        if (hasActiveCollectionFilters()) {
          clearCollectionFiltersAndScope();
          return;
        }
      }
      const target = event.target as HTMLElement | null;
      const isEditableTarget = Boolean(target?.closest('input, textarea, select, [contenteditable="true"]'));
      if (tapBpmModal?.classList.contains('open')) {
        if (event.code === 'Space') {
          event.preventDefault();
          registerTapBpmTap();
        }
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'd' && deleteTrackModal?.classList.contains('open')) {
        const now = Date.now();
        const isQuickRepeat = now - lastDeleteShortcutAt <= deleteShortcutDoubleTapMs;
        if (isQuickRepeat && pendingDeleteTrackIds.length) {
          event.preventDefault();
          if (deleteTrackRemoveFileEl) deleteTrackRemoveFileEl.checked = true;
          void confirmDeleteTracks();
        }
        lastDeleteShortcutAt = 0;
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        commandPaletteActiveIndex = 0;
        openModal(commandPaletteModal);
        renderCommandPalette(commandPaletteInput?.value ?? '');
        commandPaletteInput?.focus();
        commandPaletteInput?.select();
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        commandPaletteActiveIndex = 0;
        openModal(commandPaletteModal);
        renderCommandPalette(commandPaletteInput?.value ?? '');
        commandPaletteInput?.focus();
        commandPaletteInput?.select();
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        openModal(shortcutsModal);
        return;
      }
      if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (target?.closest('input, textarea, select, button, [contenteditable="true"]')) return;
        event.preventDefault();
        setKeyboardPane(activeKeyboardPane === 'list' ? 'detail' : 'list', { focus: true });
        return;
      }
      if (event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        stepSelectionInList(1);
        return;
      }
      if (event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        stepSelectionInList(-1);
        return;
      }
      if (isEditableTarget) {
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'p') {
        if (activeTrackId != null) {
          event.preventDefault();
          void previewTrack(activeTrackId);
        }
        return;
      }
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        if (activeTrackId != null) {
          event.preventDefault();
          const row = listEl.querySelector<HTMLElement>(`.row[data-id="${activeTrackId}"]`);
          const rect = row?.getBoundingClientRect();
          openTrackContextMenu(activeTrackId, rect ? rect.left + 48 : 120, rect ? rect.bottom - 4 : 120, row);
        }
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'm') {
        if (toggleCurrentAudioMute()) {
          event.preventDefault();
          return;
        }
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'c') {
        if (currentPanel === 'activity') {
          event.preventDefault();
          void copyActivityLogs();
          return;
        }
        event.preventDefault();
        void copyActiveTrackPath();
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && ['s', 'i'].includes(event.key.toLowerCase())) {
        if (activeTrackId != null) {
          event.preventDefault();
          toggleTrackSelection(activeTrackId);
        }
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'b') {
        if (activeTrackId != null) {
          event.preventDefault();
          openTapBpmModal();
        }
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'e') {
        if (activeTrackId != null) {
          event.preventDefault();
          openEditMetadataModal();
        }
        return;
      }
      if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'd') {
        const now = Date.now();
        const isQuickRepeat = now - lastDeleteShortcutAt <= deleteShortcutDoubleTapMs;
        const selectedIds = [...selectedTrackIds].filter((id) => Number.isFinite(id));
        if (selectedIds.length) {
          event.preventDefault();
          lastDeleteShortcutAt = now;
          openDeleteTracksModal(selectedIds, 'bulk');
        } else if (activeTrackId != null) {
          event.preventDefault();
          lastDeleteShortcutAt = now;
          openDeleteTracksModal([activeTrackId], 'single');
        }
        return;
      }
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchEl.focus();
        searchEl.select();
        return;
      }
      if (event.key === 'PageDown' && activeKeyboardPane === 'list') {
        event.preventDefault();
        stepSelectionInListPage(1);
        return;
      }
      if (event.key === 'PageUp' && activeKeyboardPane === 'list') {
        event.preventDefault();
        stepSelectionInListPage(-1);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        stepSelectionInList(1);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        stepSelectionInList(-1);
        return;
      }
      if (event.key === 'ArrowLeft') {
        if (seekCurrentAudio(event.shiftKey ? -15 : -5)) {
          event.preventDefault();
          return;
        }
      }
      if (event.key === 'ArrowRight') {
        if (seekCurrentAudio(event.shiftKey ? 15 : 5)) {
          event.preventDefault();
          return;
        }
      }
      if (event.key === 'Enter' && activeTrackId != null) {
        event.preventDefault();
        playHighlightedTrackImmediately();
        return;
      }
      if (event.key.toLowerCase() === 'a' && activeTrack()) {
        event.preventDefault();
        navigateLibrary('artist', String(activeTrack()?.artist ?? ''));
        return;
      }
      if (event.key.toLowerCase() === 'l' && activeTrack() && albumNameFor(activeTrack() ?? {})) {
        event.preventDefault();
        const track = activeTrack();
        if (!track) return;
        navigateLibrary('album', albumNameFor(track), String(track.artist ?? ''));
        return;
      }
      if (event.code !== 'Space') return;
      const audio = document.getElementById('local-audio') as HTMLAudioElement | null;
      if (!audio) return;
      event.preventDefault();
      if (audio.paused) audio.play().catch(() => {}); else audio.pause();
    });

    // ── Cover modal ───────────────────────────────────────────────────────────
    closeCover.addEventListener('click', () => { closeModal(coverModal); });
    coverModal.addEventListener('click', (e) => {
      if (e.target === coverModal) { closeModal(coverModal); }
    });
    document.getElementById('close-artwork-candidates-modal')?.addEventListener('click', () => {
      closeModal(artworkCandidatesModal);
    });
    closeNewSetModalBtn?.addEventListener('click', () => {
      closeModal(newSetModal);
    });
    cancelNewSetModalBtn?.addEventListener('click', () => {
      closeModal(newSetModal);
    });
    createNewSetModalBtn?.addEventListener('click', () => {
      void createPlaylistFromModal();
    });
    detailNewSetNameInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void createPlaylistFromModal();
      }
    });
    newSetModal?.addEventListener('click', (event) => {
      if (event.target === newSetModal) {
        closeModal(newSetModal);
      }
    });
    artworkCandidatesModal?.addEventListener('click', (event) => {
      if (event.target === artworkCandidatesModal) {
        closeModal(artworkCandidatesModal);
        return;
      }
      const choiceButton = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-artwork-choice-index]');
      if (!choiceButton) return;
      const candidateUrl = String(choiceButton.dataset.artworkUrl ?? '').trim();
      if (!candidateUrl) return;
      const candidateLabel = String(choiceButton.dataset.artworkLabel ?? 'album image').trim() || 'album image';
      const candidateProvider = String(choiceButton.dataset.artworkProvider ?? '').trim();
      const previousLabel = choiceButton.textContent ?? candidateLabel;
      choiceButton.disabled = true;
      choiceButton.textContent = 'Applying…';
      void (async () => {
        try {
          await applyArtworkCandidate(candidateUrl, candidateLabel, candidateProvider);
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Could not apply the selected album image.', 'error');
        } finally {
          choiceButton.disabled = false;
          choiceButton.textContent = previousLabel;
        }
      })();
    });

    // ── Search / sort / filter ────────────────────────────────────────────────
    let searchTimer: ReturnType<typeof setTimeout> | null = null;
    searchEl.addEventListener('input', () => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        void loadTracks(searchEl.value.trim());
        renderFilterBar();
      }, 200);
    });
    searchEl.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const firstVisible = visibleTracksOrdered()[0];
      if (!firstVisible) return;
      openPanel('track');
      setKeyboardPane('list', { focus: true });
      void selectTrack(String(firstVisible.id), true, true);
    });
    [bpmMinEl, bpmMaxEl].forEach((el) => el.addEventListener('input', () => {
      renderList(tracks);
      syncActiveTrackRowHighlight();
      renderFilterBar();
    }));
    keyFilterEl.addEventListener('input', () => {
      renderList(tracks);
      syncActiveTrackRowHighlight();
      syncKeyWheelButton();
      renderFilterBar();
    });
    showOnlyNoBpmEl?.addEventListener('change', () => loadTracks(searchEl.value.trim()));
    showPendingGoogleDriveImportsEl?.addEventListener('change', () => {
      renderList(tracks);
      ensureActiveTrackSelection();
    });
    libraryPanel.addEventListener('change', (event) => {
      const target = event.target as HTMLInputElement | null;
      if (!target || target.id !== 'hide-duplicate-copies') return;
      preferences.hideDuplicateCopies = target.checked;
      savePreferences();
      syncHideDuplicateCopiesControl();
      renderList(tracks);
      ensureActiveTrackSelection();
      if (selectedDetailTrackId != null) {
        void refreshSelectedTrackRecommendations({ resetPage: true });
      }
    });
    hideUnknownArtistsEl.addEventListener('change', () => {
      renderList(tracks);
      ensureActiveTrackSelection();
      if (selectedDetailTrackId != null) {
        void refreshSelectedTrackRecommendations({ resetPage: true });
      }
    });
    sortsEl.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest('button[data-sort]') as HTMLButtonElement | null;
      if (!button) return;
      const clicked = button.dataset.sort ?? '';
      if (clicked.endsWith('-asc')) {
        const base = clicked.slice(0, -4);
        sortMode = sortMode === `${base}-asc` ? `${base}-desc` : `${base}-asc`;
        const labels = sortToggleLabels[button.id];
        if (labels) button.textContent = sortMode.endsWith('-desc') ? labels[1] : labels[0];
      } else {
        sortMode = clicked;
      }
      if (frozenTrackIdsDuringScan?.length && ['queued', 'running'].includes(activeScanStatus)) {
        frozenTrackIdsDuringScan = [...tracks]
          .sort(compareTracks)
          .map((track) => Number(track.id))
          .filter((id) => Number.isFinite(id));
      }
      setActiveSortButton(sortMode);
      renderList(tracks);
    });

    // ── Boot ──────────────────────────────────────────────────────────────────
      try {
        preferences = parsePreferences(localStorage.getItem(preferencesKey));
        applyTheme(preferences.theme);
        setGenreColorOverrides(preferences.genreColors);
        try {
          const savedFavs = localStorage.getItem(gdriveFavoritesKey);
          if (savedFavs) favoritedGoogleDriveFolders = JSON.parse(savedFavs) as Array<{ id: string; name: string }>;
        } catch { /* ignore */ }
        loadCloudFolderBrowserState();
        const savedDirectory = localStorage.getItem(scanDirectoryKey);
        if (savedDirectory) scanDirectoryEl.value = savedDirectory;
      updateScanDirectoryDisplay();
      syncAddMusicUi();
      syncHideDuplicateCopiesControl();
      const savedNewTrackIds = JSON.parse(localStorage.getItem(recentNewTrackIdsKey) || '[]');
      if (Array.isArray(savedNewTrackIds)) {
        recentNewTrackIds = new Set(savedNewTrackIds.map((value) => Number(value)).filter((id) => Number.isFinite(id)));
      }
      setListDensity((localStorage.getItem(listDensityKey) as 'comfortable' | 'compact' | null) || preferences.defaultListDensity);
    } catch {
      updateScanDirectoryDisplay();
      syncAddMusicUi();
      preferences = { ...defaultPreferences };
      applyTheme(preferences.theme);
      syncHideDuplicateCopiesControl();
      setListDensity(preferences.defaultListDensity);
    }
    document.getElementById('empty-choose-folder-btn')?.addEventListener('click', () => {
      openAddMusicSourceModal();
    });
    document.getElementById('empty-start-scan-btn')?.addEventListener('click', () => {
      void triggerScan();
    });
    quickChooseFolderBtn?.addEventListener('click', () => {
      openAddMusicSourceModal();
    });
    openCommandPaletteBtn?.addEventListener('click', () => {
      commandPaletteActiveIndex = 0;
      openModal(commandPaletteModal);
      renderCommandPalette(commandPaletteInput?.value ?? '');
      commandPaletteInput?.focus();
    });
    closeCommandPaletteBtn?.addEventListener('click', () => {
      closeModal(commandPaletteModal);
    });
    closeShortcutsBtn?.addEventListener('click', () => {
      closeModal(shortcutsModal);
    });
    closeEditMetadataBtn?.addEventListener('click', () => {
      closeModal(editMetadataModal);
      returnToSongsPane();
    });
    closeDeleteTrackBtn?.addEventListener('click', () => {
      closeDeleteTracksModal();
    });
    closeTapBpmBtn?.addEventListener('click', () => {
      closeModal(tapBpmModal);
      returnToSongsPane();
    });
    closeGoogleAuthUpsellBtn?.addEventListener('click', () => {
      dismissGoogleAuthUpsell();
    });
    document.getElementById('close-vpn-warning')?.addEventListener('click', () => {
      stopGoogleSignInPoll();
      closeModal(vpnWarningModal);
    });
    document.getElementById('vpn-warning-dismiss-btn')?.addEventListener('click', () => {
      stopGoogleSignInPoll();
      closeModal(vpnWarningModal);
    });
    document.getElementById('vpn-warning-try-again-btn')?.addEventListener('click', () => {
      closeModal(vpnWarningModal);
      void signInWithGoogle();
    });
    closeGoogleDriveFolderModalBtn?.addEventListener('click', () => {
      closeModal(googleDriveFolderModal);
    });
    closeCloudFolderModalBtn?.addEventListener('click', () => {
      closeModal(cloudFolderModal);
    });
    closeAddMusicSourceModalBtn?.addEventListener('click', () => {
      closeModal(addMusicSourceModal);
    });
    document.getElementById('add-music-source-local-btn')?.addEventListener('click', () => {
      void chooseLocalMusicSource();
    });
    document.getElementById('add-music-source-google-drive-btn')?.addEventListener('click', () => {
      if (!canUseGoogleDriveFeature()) {
        if (googleSignedInUser()) {
          void openGoogleDriveUpgradeFlow();
        } else {
          showToast(googleDriveFeatureStatusLabel(), 'warning');
          openGoogleAuthModal();
        }
        return;
      }
      void chooseGoogleDriveMusicSource();
    });
    document.getElementById('add-music-source-google-auth-btn')?.addEventListener('click', () => {
      openGoogleAuthModal();
    });
    document.getElementById('add-music-source-dropbox-btn')?.addEventListener('click', () => {
      void chooseCloudMusicSource('dropbox');
    });
    document.getElementById('add-music-source-dropbox-auth-btn')?.addEventListener('click', () => {
      void startCloudSignIn('dropbox');
    });
    document.getElementById('sync-folders-btn')?.addEventListener('click', () => {
      void syncFoldersFromSongsPane();
    });
    commandPaletteModal?.addEventListener('click', (event) => {
      if (event.target === commandPaletteModal) closeModal(commandPaletteModal);
    });
    shortcutsModal?.addEventListener('click', (event) => {
      if (event.target === shortcutsModal) closeModal(shortcutsModal);
    });
    editMetadataModal?.addEventListener('click', (event) => {
      if (event.target === editMetadataModal) {
        closeModal(editMetadataModal);
        returnToSongsPane();
      }
    });
    deleteTrackModal?.addEventListener('click', (event) => {
      if (event.target === deleteTrackModal) closeDeleteTracksModal();
    });
    quitAppModal?.addEventListener('click', (event) => {
      if (event.target === quitAppModal) {
        void closeQuitAppModal();
      }
    });
    tapBpmModal?.addEventListener('click', (event) => {
      if (event.target === tapBpmModal) {
        closeModal(tapBpmModal);
        returnToSongsPane();
      }
    });
    googleAuthUpsellModal?.addEventListener('click', (event) => {
      if (event.target === googleAuthUpsellModal) dismissGoogleAuthUpsell();
    });
    googleDriveFolderModal?.addEventListener('click', (event) => {
      if (event.target === googleDriveFolderModal) closeModal(googleDriveFolderModal);
    });
    cloudFolderModal?.addEventListener('click', (event) => {
      if (event.target === cloudFolderModal) closeModal(cloudFolderModal);
    });
    addMusicSourceModal?.addEventListener('click', (event) => {
      if (event.target === addMusicSourceModal) closeModal(addMusicSourceModal);
    });
    vpnWarningModal?.addEventListener('click', (event) => {
      if (event.target === vpnWarningModal) { stopGoogleSignInPoll(); closeModal(vpnWarningModal); }
    });
    deleteTrackModal?.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const focusables = [deleteTrackRemoveFileEl, confirmDeleteTrackBtn].filter(Boolean) as HTMLElement[];
      if (!focusables.length) return;
      const currentIndex = focusables.findIndex((element) => element === document.activeElement);
      const nextIndex = event.shiftKey
        ? (currentIndex <= 0 ? focusables.length - 1 : currentIndex - 1)
        : (currentIndex === -1 || currentIndex >= focusables.length - 1 ? 0 : currentIndex + 1);
      event.preventDefault();
      focusables[nextIndex]?.focus();
    });
    quitAppModal?.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const focusables = [cancelQuitAppBtn, confirmQuitAppBtn].filter(Boolean) as HTMLElement[];
      if (!focusables.length) return;
      const currentIndex = focusables.findIndex((element) => element === document.activeElement);
      const nextIndex = event.shiftKey
        ? (currentIndex <= 0 ? focusables.length - 1 : currentIndex - 1)
        : (currentIndex === -1 || currentIndex >= focusables.length - 1 ? 0 : currentIndex + 1);
      event.preventDefault();
      focusables[nextIndex]?.focus();
    });
    document.getElementById('save-edit-metadata-btn')?.addEventListener('click', () => {
      void saveEditMetadataModal();
    });
    googleAuthMainBtn?.addEventListener('click', () => {
      openGoogleAuthModal();
    });
    document.getElementById('google-auth-upsell-sign-in-btn')?.addEventListener('click', () => {
      dismissGoogleAuthUpsell();
      if (googleSignedInUser() && !canUseGoogleDriveFeature()) {
        void openProUpgradePage();
        return;
      }
      void signInWithGoogle();
    });
    document.getElementById('google-auth-modal-sign-out-btn')?.addEventListener('click', () => {
      void logoutGoogleAuth();
    });
    document.getElementById('google-auth-upsell-decline-btn')?.addEventListener('click', () => {
      dismissGoogleAuthUpsell();
      showToast('Quick scan stays unavailable until you sign in with Google.', 'info');
    });
    confirmDeleteTrackBtn?.addEventListener('click', () => {
      void confirmDeleteTracks();
    });
    closeQuitAppBtn?.addEventListener('click', () => {
      void closeQuitAppModal();
    });
    cancelQuitAppBtn?.addEventListener('click', () => {
      void closeQuitAppModal();
    });
    confirmQuitAppBtn?.addEventListener('click', () => {
      void confirmQuitApp();
    });
    tapBpmResetBtn?.addEventListener('click', () => {
      resetTapBpmState();
      tapBpmResetBtn?.focus();
    });
    tapBpmHalfBtn?.addEventListener('click', () => {
      adjustTapBpm(0.5);
      tapBpmHalfBtn?.focus();
    });
    tapBpmDoubleBtn?.addEventListener('click', () => {
      adjustTapBpm(2);
      tapBpmDoubleBtn?.focus();
    });
    tapBpmSaveBtn?.addEventListener('click', () => {
      void saveTapBpmValue();
    });
    tapBpmManualInputEl?.addEventListener('input', () => {
      const value = parseFloat(tapBpmManualInputEl.value);
      tapBpmTapTimes = [];
      tapBpmValue = Number.isFinite(value) && value > 0 ? Math.round(value * 10) / 10 : 0;
      if (tapBpmStatusEl) {
        tapBpmStatusEl.textContent = tapBpmValue > 0
          ? 'Manual BPM ready to save.'
          : 'Type a BPM value or tap Space repeatedly.';
      }
      updateTapBpmUi();
    });
    tapBpmManualInputEl?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void saveTapBpmValue();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal(tapBpmModal);
        returnToSongsPane();
      }
    });
    editMetadataModal?.querySelectorAll<HTMLInputElement>('input').forEach((input) => {
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void saveEditMetadataModal();
      });
    });
    document.addEventListener('focusin', (event) => {
      const input = event.target as HTMLInputElement | null;
      if (!metadataSuggestionKeyForInput(input)) return;
      requestAnimationFrame(() => showInputSuggestions(input));
    });
    document.addEventListener('input', (event) => {
      const input = event.target as HTMLInputElement | null;
      if (!metadataSuggestionKeyForInput(input)) return;
      syncMetadataSuggestions(input);
    });
    document.addEventListener('change', (event) => {
      const input = event.target as HTMLInputElement | null;
      if (!metadataSuggestionKeyForInput(input)) return;
      syncMetadataSuggestions(input, { closeOnExactMatch: true });
    });
    editMetadataModal?.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      if ((event.target as HTMLElement | null)?.closest('button')) return;
      event.preventDefault();
      void saveEditMetadataModal();
    });
    deleteTrackModal?.querySelectorAll<HTMLInputElement>('input').forEach((input) => {
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        void confirmDeleteTracks();
      });
    });
    updateTapBpmUi();
    commandPaletteInput?.addEventListener('input', () => {
      renderCommandPalette(commandPaletteInput.value);
    });
    commandPaletteInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeModal(commandPaletteModal);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!commandPaletteResults.length) return;
        commandPaletteActiveIndex = Math.min(commandPaletteResults.length - 1, commandPaletteActiveIndex + 1);
        syncCommandPaletteSelection();
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!commandPaletteResults.length) return;
        commandPaletteActiveIndex = Math.max(0, commandPaletteActiveIndex - 1);
        syncCommandPaletteSelection();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        const active = commandPaletteList?.querySelector<HTMLElement>(`.command-palette-item[data-command-index="${commandPaletteActiveIndex}"]`);
        active?.click();
      }
    });
    quickStartScanBtn?.addEventListener('click', () => {
      void triggerScan();
    });
    scanPreflightEl?.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('#scan-preflight-dismiss-btn');
      if (!button) return;
      const message = scanPreflightEl.textContent?.replace(/\s*Dismiss\s*$/, '').trim() ?? '';
      dismissedSelectedSourceLabel = message;
      scanPreflightEl.textContent = '';
    });
    selectedSourceIndicatorEl?.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('#selected-source-dismiss-btn');
      if (!button) return;
      const message = selectedSourceIndicatorEl.querySelector('em')?.textContent?.trim() ?? '';
      dismissedSelectedSourceIndicatorLabel = message;
      selectedSourceIndicatorEl.hidden = true;
      selectedSourceIndicatorEl.removeAttribute('data-source');
      selectedSourceIndicatorEl.textContent = '';
    });
    const quickSyncGenresBtn = document.getElementById('quick-sync-genres-btn') as HTMLButtonElement | null;
    quickSyncGenresBtn?.addEventListener('click', async () => {
      quickSyncGenresBtn.disabled = true;
      const toastKey = 'genre-sync';
      try {
        const res = await fetch('/api/genres/sync', { method: 'POST' });
        const body = await res.json().catch(() => null) as { ok?: boolean; pushed?: number; pulled?: number; skipped?: string; error?: string } | null;
        if (body?.ok) {
          showToast(`Genres synced: ${body.pushed ?? 0} sent, ${body.pulled ?? 0} updated from the server.`, 'success', undefined, { toastKey });
          if ((body.pulled ?? 0) > 0) await loadTracks(searchEl.value.trim());
        } else if (body?.skipped) {
          showToast(`Genre sync skipped: ${body.skipped}. Turn on server sync and sign in with Google.`, 'warning', undefined, { toastKey });
        } else {
          showToast(`Genre sync failed: ${body?.error ?? res.statusText}`, 'error', undefined, { toastKey });
        }
      } catch (error) {
        showToast(`Genre sync failed: ${error instanceof Error ? error.message : String(error)}`, 'error', undefined, { toastKey });
      } finally {
        quickSyncGenresBtn.disabled = false;
      }
    });

    quickAnalyzeAllArtworkBtn?.addEventListener('click', () => {
      analyzeAllArtworkFromLoadedTracks();
    });
    const unsubscribeQuitRequest = adapter.onQuitRequested(() => {
      openQuitAppModal();
    });
    listEl.tabIndex = 0;
    detailEl.tabIndex = 0;
    listEl.addEventListener('focus', () => setKeyboardPane('list'));
    detailEl.addEventListener('focus', () => setKeyboardPane('detail'));
    setKeyboardPane('list');
    quickFilterBarEl?.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLElement>('.quick-filter-btn[data-filter]');
      if (!button) return;
      setActiveQuickFilter(button.dataset.filter ?? '');
    });
    listEl.addEventListener('scroll', () => {
      if (!listIsVirtualized || !currentRenderedList.length) return;
      if (listScrollRaf) cancelAnimationFrame(listScrollRaf);
      listScrollRaf = requestAnimationFrame(() => {
        listScrollRaf = 0;
        const scrollTop = listEl.scrollTop;
        renderVisibleTrackWindow(currentRenderedList, scrollTop);
        listEl.scrollTop = scrollTop;
      });
    });
    listDensityEl?.addEventListener('change', () => {
      setListDensity(listDensityEl.value);
    });
    document.body.addEventListener('dragover', (event) => {
      event.preventDefault();
    });
    document.body.addEventListener('drop', (event) => {
      event.preventDefault();
      const files = Array.from(event.dataTransfer?.files ?? []);
      const first = files[0];
      if (!first) return;
      const candidate = String((first as File & { path?: string }).path ?? '');
      if (!candidate) return;
      const directory = candidate.replace(/\/[^/]+$/, '');
      if (!directory) return;
      scanSourceMode = 'local';
      selectedSourceIndicatorVisible = true;
      scanDirectoryEl.value = directory;
      updateScanDirectoryDisplay();
      syncAddMusicUi();
      void preflightDirectory(directory);
      showToast('Dropped folder ready to scan.', 'success');
    });
    scanDirectoryEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        void triggerScan();
      }
    });
    setScanStatus('Idle');
    setScanProgressSource('Local scan');
    setScanProgress(0, 0, 'No scan in progress');
    resetScanLog();
    updateDesktopStatusBadge();
    renderQuickFilters();
    updateNowPlayingBar();
    ensureBackgroundRefreshLoop();
    updateScanDirectoryDisplay();
    renderBrowseScope();
    renderBulkToolbar();
    void preflightDirectory(scanDirectoryEl.value);
    loadSets().then(() => {
      renderBulkToolbar();
      if (preferences.loadLibraryOnStartup) {
        return loadTracks();
      }
      tracks = [];
      renderList(tracks);
      detailEl.innerHTML = `
        <div class="empty empty-state">
          <strong>Library autoload is turned off.</strong>
          <span>Your saved tracks are still in the app database, but they will stay hidden until you start a scan or load the library manually.</span>
          <div class="empty-actions">
            <button type="button" class="btn" id="startup-empty-load-library-btn">Load Library</button>
            <button type="button" class="btn" id="startup-empty-start-scan-btn">Start Scan</button>
          </div>
        </div>
      `;
      document.getElementById('startup-empty-load-library-btn')?.addEventListener('click', () => {
        void loadTracks(searchEl.value.trim());
      });
      document.getElementById('startup-empty-start-scan-btn')?.addEventListener('click', () => {
        void triggerScan();
      });
      syncAddMusicUi();
      return Promise.resolve();
    });
    void loadLibraryOverview();
    void loadRuntimeHealth();
    void loadWatchFolders();
    const handleWindowFocus = () => {
      void loadRuntimeHealth();
    };
    window.addEventListener('focus', handleWindowFocus);
    void loadScanHistory();

    return () => {
      stopStreamingScanJob();
      if (backgroundRefreshTimer) clearInterval(backgroundRefreshTimer);
      if (activityLogAutoRefreshTimer) clearInterval(activityLogAutoRefreshTimer);
      if (queuedDbRefreshTimer) clearTimeout(queuedDbRefreshTimer);
      if (scanLogFlushTimer) clearTimeout(scanLogFlushTimer);
      if (listScrollRaf) cancelAnimationFrame(listScrollRaf);
      if (searchTimer) clearTimeout(searchTimer);
      trackDetailAbortController?.abort();
      window.removeEventListener('focus', handleWindowFocus);
      unsubscribeQuitRequest();
    };
  }, [adapter]);

  return null;
}
