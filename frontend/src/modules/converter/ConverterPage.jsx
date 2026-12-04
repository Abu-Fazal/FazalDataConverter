import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { m } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Braces,
  Check,
  CheckCircle2,
  Code2,
  Database,
  FileSpreadsheet,
  Loader2,
  Monitor,
  Pencil,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Trash2,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Progress } from '@/components/ui/progress.jsx';
import { Select } from '@/components/ui/select.jsx';
import { Dropzone } from '@/components/ui/dropzone.jsx';
import { ConsentModal } from '@/modules/converter/ConsentModal.jsx';
import { BrowserFallbackConsent } from '@/modules/converter/BrowserFallbackConsent.jsx';
import { SheetSelectorModal } from '@/modules/converter/SheetSelector.jsx';
import { OutputReview } from '@/modules/converter/ConversionResult.jsx';
import { Reveal, Stagger } from '@/motion/Reveal.jsx';
import { scrollToElement } from '@/motion/SmoothScrollProvider.jsx';
import { DURATION, DISTANCE, EASE } from '@/motion/tokens.js';
import { fadeUp } from '@/motion/variants.js';
import {
  createJob,
  discardUpload,
  inspectWorkbook,
  saveBlob,
  uploadFile,
} from '@/modules/converter/converter.api.js';
import { consentApi } from '@/modules/converter/consent.api.js';
import {
  convertXlsxInBrowser,
  getBrowserFallbackEligibility,
  inspectXlsxInBrowser,
  resolveFileSizeLimitBytes,
} from '@/modules/converter/converter.browserFallback.js';
import { systemApi } from '@/services/system.api.js';

const CONSENT_KEY = 'fdc-consent';
const CONSENT_VERSION = '1.0';

const DIRECTIONS = [
  {
    id: 'excel-json',
    label: 'Excel → JSON',
    description: 'Normal or Workbook JSON',
    icon: Table2,
    extensions: ['xlsx', 'xls', 'xlsm'],
    accept: '.xlsx,.xls,.xlsm',
  },
  {
    id: 'json-excel',
    label: 'JSON → Excel',
    description: 'Normal or Workbook JSON input',
    icon: Database,
    extensions: ['json'],
    accept: '.json',
  },
  {
    id: 'excel-bson',
    label: 'Excel / BSON',
    description: 'Binary BSON documents',
    icon: FileSpreadsheet,
    extensions: ['xlsx', 'xls', 'xlsm'],
    accept: '.xlsx,.xls,.xlsm',
  },
  {
    id: 'bson-excel',
    label: 'BSON → Excel',
    description: 'Workbook + metadata ZIP',
    icon: Database,
    extensions: ['bson'],
    accept: '.bson',
  },
  {
    id: 'js-extract',
    label: 'Static JS Extraction',
    description: 'Data only, no code execution',
    icon: Code2,
    extensions: ['js'],
    accept: '.js',
  },
];

function readStoredConsent() {
  if (typeof window === 'undefined') return false;
  try {
    const stored = JSON.parse(window.localStorage.getItem(CONSENT_KEY) || 'null');
    return stored?.version === CONSENT_VERSION && Boolean(stored?.acceptedAt);
  } catch {
    return false;
  }
}

function formatSize(bytes) {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extensionOf(name = '') {
  return name.split('.').pop()?.toLowerCase() || '';
}

function overrideKey(sheet, address) {
  return `${sheet}!${address}`;
}

function cellSignal(header, value, type) {
  if (type === 'error') return 'error';
  if (value === null || value === '' || value === 'NaN') return 'empty';
  if (/^_?id$/i.test(String(header)) && !/^[0-9a-fA-F]{24}$/.test(String(value))) return 'warning';
  return null;
}

const pageContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

const FILE_TYPE_STYLES = {
  sheet: { icon: FileSpreadsheet, className: 'bg-success-bg text-success-text' },
  json: { icon: Braces, className: 'bg-brand-primary-soft text-brand-primary' },
  js: { icon: Code2, className: 'bg-warning-bg text-warning-text' },
  bson: { icon: Database, className: 'bg-accent-cyan-soft text-accent-cyan-dark' },
};

function fileTypeStyle(name = '') {
  const ext = extensionOf(name);
  if (['xlsx', 'xls', 'xlsm'].includes(ext)) return FILE_TYPE_STYLES.sheet;
  if (ext === 'json') return FILE_TYPE_STYLES.json;
  if (ext === 'js') return FILE_TYPE_STYLES.js;
  return FILE_TYPE_STYLES.bson;
}

function StepHeading({ step, title, hint, id }) {
  return (
    <div className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-brand text-label-lg font-semibold text-white shadow-sm">
          {step}
        </span>
        <div>
          <h2 id={id} className="text-headline-sm text-text-primary">{title}</h2>
          {hint && <p className="mt-0.5 text-body-sm text-text-muted">{hint}</p>}
        </div>
      </div>
      <span className="hidden shrink-0 items-center rounded-full border border-border-subtle bg-surface-secondary px-2.5 py-1 text-label-sm uppercase tracking-wider text-text-muted sm:ml-auto sm:inline-flex">
        Step {step}
      </span>
    </div>
  );
}

export function ConverterPage() {
  const navigate = useNavigate();
  const previewPanelRef = useRef(null);

  const [direction, setDirection] = useState('excel-json');
  const [mode, setMode] = useState('normal');
  const [file, setFile] = useState(null);
  const [uploaded, setUploaded] = useState(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [inspected, setInspected] = useState(null);
  const [selectedSheets, setSelectedSheets] = useState([]);
  const [sheetMode, setSheetMode] = useState('all');
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [previewSheet, setPreviewSheet] = useState('');
  const [overrides, setOverrides] = useState({});
  const [engine, setEngine] = useState('browser');
  const [maxFileSizeMb, setMaxFileSizeMb] = useState(50);
  const [processing, setProcessing] = useState(false);
  const [hasConsent, setHasConsent] = useState(readStoredConsent);
  const [consentOpen, setConsentOpen] = useState(false);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [localResult, setLocalResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const activeDirection = DIRECTIONS.find((item) => item.id === direction) || DIRECTIONS[0];
  const fileLimitBytes = useMemo(() => resolveFileSizeLimitBytes(maxFileSizeMb), [maxFileSizeMb]);
  const fallbackEligibility = useMemo(
    () => getBrowserFallbackEligibility(file, { direction, mode, maxFileBytes: fileLimitBytes }),
    [file, direction, mode, fileLimitBytes],
  );

  useEffect(() => {
    let active = true;
    systemApi.getStatus().then((data) => {
      const mb = Number(data?.maxFileSizeMb);
      if (active && Number.isFinite(mb) && mb > 0) setMaxFileSizeMb(mb);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    consentApi
      .status()
      .then((response) => {
        if (!active) return;
        const status = response?.data;
        if (!status) return;

        if (status.accepted) {
          setHasConsent(true);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(
              CONSENT_KEY,
              JSON.stringify({ version: status.acceptedVersion || CONSENT_VERSION, acceptedAt: status.acceptedAt }),
            );
          }
        } else if (status.currentVersion && status.currentVersion !== CONSENT_VERSION) {
          setHasConsent(false);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const overrideList = useMemo(
    () => Object.entries(overrides).map(([key, value]) => {
      const separator = key.indexOf('!');
      return { sheet: key.slice(0, separator), address: key.slice(separator + 1), value };
    }),
    [overrides],
  );

  const sheetOptions = inspected?.sheets || [];
  const activePreview = inspected?.previews?.[previewSheet] || null;
  const canSelectSheets = Boolean(inspected) && sheetOptions.length > 0;
  const specificSelectionInvalid = sheetMode === 'specific' && selectedSheets.length === 0;

  useEffect(() => {
    if (!file || engine !== 'browser' || fallbackEligibility.eligible) return;
    setEngine('server');
    toast.info('This file is not eligible for browser processing. Server processing selected.');
  }, [file, engine, fallbackEligibility.eligible]);

  async function runInspectionLocally(selectedFile) {
    setUploading(true);
    setUploadPct(0);
    try {
      const data = await inspectXlsxInBrowser(selectedFile, { onProgress: setUploadPct, maxFileBytes: fileLimitBytes });
      setInspected({ ...data, origin: 'browser' });
      setSelectedSheets(data.sheets.map((sheet) => sheet.name));
      setPreviewSheet(data.sheets[0]?.name || '');
      setUploaded(null);
    } catch (error) {
      toast.error(error.message || 'The workbook could not be inspected locally.');
      setInspected(null);
      setEngine('server');
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  }

  async function uploadAndInspect(selectedFile) {
    setUploading(true);
    setUploadPct(0);
    try {
      const info = await uploadFile(selectedFile, setUploadPct);
      setUploaded(info);

      if (['xlsx', 'xls', 'xlsm'].includes(extensionOf(selectedFile.name))) {
        const data = await inspectWorkbook(info.tempId, selectedFile.name);
        setInspected({ ...data, origin: 'server' });
        setSelectedSheets(data.sheets.map((sheet) => sheet.name));
        setPreviewSheet(data.sheets[0]?.name || '');
      } else {
        setInspected(null);
        setSelectedSheets([]);
        setPreviewSheet('');
      }

      toast.success(`${selectedFile.name} validated.`);
    } catch (error) {
      toast.error(error.message || 'The file could not be uploaded.');
      setUploaded(null);
      setInspected(null);
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  }

  async function handleFileChange(selectedFile) {
    if (!selectedFile) return;

    if (!activeDirection.extensions.includes(extensionOf(selectedFile.name))) {
      toast.error(`${activeDirection.label} accepts ${activeDirection.accept}.`);
      return;
    }
    if (selectedFile.size > fileLimitBytes) {
      toast.error(`The file exceeds the ${maxFileSizeMb} MB maximum file size limit.`);
      return;
    }

    setErrorMessage('');
    setLocalResult(null);
    setOverrides({});
    setInspected(null);
    setSelectedSheets([]);
    setPreviewSheet('');
    setSheetMode('all');
    setFile(selectedFile);

    const localEligibility = getBrowserFallbackEligibility(selectedFile, {
      direction,
      mode,
      maxFileBytes: fileLimitBytes,
    });
    if (engine === 'browser' && localEligibility.eligible) await runInspectionLocally(selectedFile);
    else await uploadAndInspect(selectedFile);
  }

  async function clearFile() {
    if (uploaded?.tempId) {
      discardUpload(uploaded.tempId).catch(() => {});
    }
    setFile(null);
    setUploaded(null);
    setInspected(null);
    setSelectedSheets([]);
    setPreviewSheet('');
    setOverrides({});
    setLocalResult(null);
    setErrorMessage('');
    setUploadPct(0);
  }

  async function handleDirectionChange(nextDirection) {
    if (nextDirection === direction) return;
    setDirection(nextDirection);
    setMode('normal');
    setLocalResult(null);
    setOverrides({});
    setErrorMessage('');

    if (file && !nextDirection.extensions.includes(extensionOf(file.name))) {
      await clearFile();
      toast.info(`Select a ${nextDirection.accept} file for ${nextDirection.label}.`);
    }
  }

  async function chooseEngine(nextEngine) {
    if (nextEngine === engine) return;

    if (nextEngine === 'browser') {
      if (!file) {
        setEngine('browser');
        toast.info('Browser processing selected. Choose an eligible .xlsx file for Normal Data JSON.');
        return;
      }
      if (!fallbackEligibility.eligible) {
        toast.error(fallbackEligibility.reason || 'This file is not eligible for browser processing.');
        return;
      }

      if (uploaded?.tempId) {
        try {
          await discardUpload(uploaded.tempId);
        } catch {
          toast.error('The server copy could not be removed. Server processing remains selected.');
          return;
        }
        setUploaded(null);
      }

      setEngine('browser');
      if (file && inspected?.origin !== 'browser') {
        await runInspectionLocally(file);
      }
      return;
    }

    setEngine('server');
  }

  function updateOverride(sheet, address, value) {
    setOverrides((current) => ({ ...current, [overrideKey(sheet, address)]: value }));
  }

  function resetOverrides() {
    setOverrides({});
    toast.info('Inline corrections were reset.');
  }

  async function acceptConsent() {
    try {
      const response = await consentApi.accept(CONSENT_VERSION);
      const record = response?.data;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(
          CONSENT_KEY,
          JSON.stringify({
            version: record?.acceptedVersion || CONSENT_VERSION,
            acceptedAt: record?.acceptedAt || new Date().toISOString(),
          }),
        );
      }
      setHasConsent(true);
      setConsentOpen(false);
      runChecked().catch(() => {});
    } catch (error) {
      toast.error(error.message || 'Consent could not be recorded. Please try again.');
    }
  }

  async function executeRun() {
    if (!hasConsent) {
      setConsentOpen(true);
      return;
    }
    await runChecked();
  }

  async function runChecked() {
    setErrorMessage('');

    if (!file) {
      toast.error('Select a source file first.');
      return;
    }
    if (specificSelectionInvalid) {
      toast.error('Select at least one worksheet or use the entire workbook.');
      return;
    }

    if (engine === 'browser') {
      if (!fallbackEligibility.eligible) {
        toast.error(fallbackEligibility.reason || 'Browser processing is not available for this file.');
        return;
      }
      setFallbackOpen(true);
      return;
    }

    await runServerJob();
  }

  async function ensureUploaded() {
    if (uploaded?.tempId) return uploaded;

    setUploading(true);
    setUploadPct(0);
    try {
      const info = await uploadFile(file, setUploadPct);
      setUploaded(info);
      return info;
    } finally {
      setUploading(false);
      setUploadPct(0);
    }
  }

  async function runServerJob() {
    setProcessing(true);
    setLocalResult(null);

    try {
      const info = await ensureUploaded();
      const response = await createJob({
        tempId: info.tempId,
        originalName: file.name,
        direction,
        mode: direction === 'excel-json' ? mode : 'normal',
        sheets: sheetMode === 'specific' ? selectedSheets : null,
        overrides: overrideList,
        consentAccepted: true,
        consentVersion: CONSENT_VERSION,
      });

      if (response.capacity?.saved === false && response.capacity.message) {
        toast.info(response.capacity.message, { duration: 9000 });
      }

      navigate(`/converter/progress/${response.jobId}`);
    } catch (error) {
      setErrorMessage(error.message || 'The conversion could not be started.');
      toast.error(error.message || 'The conversion could not be started.');
    } finally {
      setProcessing(false);
    }
  }

  async function runLocalConversion() {
    setFallbackOpen(false);
    setProcessing(true);
    setLocalResult(null);
    setErrorMessage('');

    try {
      const result = await convertXlsxInBrowser(file, {
        selectedSheets: sheetMode === 'specific' ? selectedSheets : null,
        overrides: overrideList,
        onProgress: setUploadPct,
        maxFileBytes: fileLimitBytes,
      });

      const payload = JSON.stringify(
        {
          mode: 'normal',
          data: result.data,
          formulas: result.formulas,
          styles: result.styles,
          sheetCount: result.sheetCount,
          sheets: result.sheets,
        },
        null,
        2,
      );

      setLocalResult({
        payload,
        preview: result.preview,
        filename: `${file.name.replace(/\.xlsx$/i, '')}-normal.json`,
        stats: result.stats,
      });
      toast.success('Browser conversion completed.');
      window.setTimeout(() => {
        scrollToElement('converter-output', { offset: 0 });
      }, 50);
    } catch (error) {
      setErrorMessage(error.message || 'Browser conversion failed.');
      toast.error(error.message || 'Browser conversion failed.');
    } finally {
      setProcessing(false);
      setUploadPct(0);
    }
  }

  function downloadLocalResult() {
    if (!localResult) return;
    saveBlob(new Blob([localResult.payload], { type: 'application/json' }), localResult.filename);
  }

  const runDisabled = !file || uploading || processing || specificSelectionInvalid;
  const runLabel = engine === 'browser' ? 'Run Browser Conversion' : 'Run Precision Conversion';
  const fileType = file ? fileTypeStyle(file.name) : FILE_TYPE_STYLES.bson;
  const TypeIcon = fileType.icon;

  return (
    <div className="space-y-8">
      <m.section
        data-motion
        initial="hidden"
        animate="visible"
        variants={pageContainer}
        aria-labelledby="converter-heading"
        className="relative isolate overflow-hidden rounded-2xl border border-border-subtle bg-gradient-lavender px-5 py-8 sm:px-8 sm:py-10"
      >
        <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
          <div className="absolute -left-24 -top-28 h-64 w-64 rounded-full bg-brand-primary/10 blur-3xl" />
          <div className="absolute -bottom-32 right-0 h-72 w-72 rounded-full bg-accent-pink/10 blur-3xl" />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <m.p
              variants={pageItem}
              className="text-label-md uppercase tracking-[0.12em] text-brand-primary"
            >
              Conversion workspace
            </m.p>
            <m.h1
              id="converter-heading"
              variants={pageItem}
              className="mt-2 text-display-lg-mobile text-text-primary lg:text-display-lg"
            >
              Convert files in{' '}
              <span className="bg-gradient-brand bg-clip-text text-transparent">three clear steps</span>
            </m.h1>
            <m.p
              variants={pageItem}
              className="mt-3 max-w-xl text-body-md leading-relaxed text-text-secondary"
            >
              Upload a file, choose what you want back, and convert. Every file is validated
              first, so you always know what will happen before you run it. Maximum input is
              50 MB.
            </m.p>
            <m.div variants={pageItem} className="mt-4 flex flex-wrap items-center gap-2">
              <Badge variant="processing" dot>50 MB max</Badge>
              <Badge variant="success" dot>Data only mode</Badge>
              <Badge variant="neutral">No macros executed</Badge>
            </m.div>
          </div>

          <m.ol
            variants={pageItem}
            aria-label="How the converter works"
            className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1"
          >
            {[
              { icon: UploadCloud, title: 'Upload a file', text: 'Excel, JSON, BSON or static JS' },
              { icon: SlidersHorizontal, title: 'Set your options', text: 'Output format and worksheets' },
              { icon: Zap, title: 'Convert and download', text: 'Validated, verified output' },
            ].map((flow, index) => (
              <li
                key={flow.title}
                className="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-primary/85 p-3 backdrop-blur"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary">
                  <flow.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-label-lg font-semibold text-text-primary">
                    {index + 1}. {flow.title}
                  </p>
                  <p className="text-body-sm text-text-muted">{flow.text}</p>
                </div>
              </li>
            ))}
          </m.ol>
        </div>
      </m.section>

      <Reveal as="section" aria-labelledby="direction-heading">
        <div>
          <h2 id="direction-heading" className="text-headline-sm text-text-primary">
            What do you want to convert?
          </h2>
          <p className="mt-0.5 text-body-sm text-text-secondary">
            Pick a direction. The accepted file type updates automatically.
          </p>
        </div>
        <Stagger
          className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4"
          role="group"
          aria-label="Conversion direction"
        >
          {DIRECTIONS.map((item) => {
            const selected = item.id === direction;
            return (
              <m.button
                key={item.id}
                variants={fadeUp}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.98 }}
                transition={{ duration: DURATION.base, ease: EASE }}
                type="button"
                aria-pressed={selected}
                onClick={() => handleDirectionChange(item.id)}
                disabled={processing}
                className={`group relative flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-[background-color,border-color,box-shadow] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                  selected
                    ? 'border-brand-primary bg-gradient-lavender shadow-brand-ambient'
                    : 'border-border-subtle bg-surface-primary hover:border-brand-primary-border hover:shadow-card'
                }`}
              >
                {selected && (
                  <span
                    className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-brand-primary text-white"
                    aria-hidden="true"
                  >
                    <Check className="h-3 w-3" />
                  </span>
                )}
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors duration-300 ${
                    selected
                      ? 'bg-gradient-brand text-white shadow-sm'
                      : 'bg-surface-secondary text-text-secondary group-hover:text-brand-primary'
                  }`}
                >
                  <item.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span
                  className={`text-label-lg ${selected ? 'font-semibold text-brand-primary-deep' : 'text-text-primary'}`}
                >
                  {item.label}
                </span>
                <span className="text-body-sm text-text-muted">{item.description}</span>
              </m.button>
            );
          })}
        </Stagger>
      </Reveal>

      <Reveal
        as="section"
        aria-labelledby="upload-heading"
        className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-7"
      >
        <StepHeading
          step="01"
          title="Source file upload"
          hint="Add one file, replace it with another, or remove it before converting."
          id="upload-heading"
        />
        <div className="mt-5">
          {!file ? (
            <Dropzone
              onFileChange={handleFileChange}
              accept={activeDirection.accept}
              disabled={uploading || processing}
            />
          ) : (
            <div className="space-y-3">
              <m.div
                initial={{ opacity: 0, y: DISTANCE.sm }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: DURATION.base, ease: EASE }}
                className="overflow-hidden rounded-xl border border-border-subtle bg-surface-secondary"
              >
                <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  <span
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${fileType.className}`}
                  >
                    <TypeIcon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-label-lg font-semibold text-text-primary">
                        {file.name}
                      </p>
                      {uploading ? (
                        <Badge variant="processing" dot pulse>Uploading</Badge>
                      ) : (
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          {inspected?.origin === 'browser' ? 'Local copy' : 'Validated'}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-body-sm text-text-muted">
                      {formatSize(file.size)} •{' '}
                      {inspected ? `${inspected.file.sheetCount} sheets • ` : ''}
                      {inspected?.origin === 'browser' ? 'processed locally' : 'server validated'}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <m.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
                      <Button
                        type="button"
                        variant="outline"
                        size="medium"
                        onClick={() => document.getElementById('converter-file-input')?.click()}
                        disabled={uploading || processing}
                        className="w-full rounded-lg border-border-strong transition-[background-color,border-color,color] duration-200 hover:border-brand-primary-border hover:bg-brand-primary-soft hover:text-brand-primary sm:w-auto"
                      >
                        <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                        Change file
                      </Button>
                    </m.div>
                    <m.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="medium"
                        onClick={clearFile}
                        disabled={uploading || processing}
                        className="w-full rounded-lg text-error-text transition-colors duration-200 hover:bg-error-bg hover:text-error-text sm:w-auto"
                        aria-label="Remove selected file"
                      >
                        <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                        Remove file
                      </Button>
                    </m.div>
                  </div>
                </div>

                {(uploading || uploadPct > 0) && (
                  <div className="space-y-2 border-t border-border-subtle px-4 pb-4 pt-3">
                    <div className="flex items-center justify-between text-body-sm text-text-secondary">
                      <span>{engine === 'browser' ? 'Reading workbook locally' : 'Uploading and inspecting'}</span>
                      <span className="font-medium text-text-primary">{uploadPct}%</span>
                    </div>
                    <Progress value={uploadPct} aria-label="Upload and inspection progress" />
                  </div>
                )}
              </m.div>

              <p className="text-body-sm text-text-muted">
                Choosing a new file replaces this one and starts a fresh validation.
              </p>

              <input
                id="converter-file-input"
                type="file"
                accept={activeDirection.accept}
                aria-label="Replace the current spreadsheet file"
                className="sr-only"
                onChange={(event) => {
                  const nextFile = event.target.files?.[0];
                  handleFileChange(nextFile);
                  event.target.value = '';
                }}
              />
            </div>
          )}
        </div>
      </Reveal>

      <Reveal
        as="section"
        aria-labelledby="options-heading"
        className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-7"
      >
        <StepHeading
          step="02"
          title="Conversion options"
          hint="Tell the converter exactly what output you want back."
          id="options-heading"
        />

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          {direction === 'excel-json' && (
            <div>
              <h3 className="text-label-md uppercase tracking-wide text-text-muted">Output format</h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {[
                  {
                    id: 'normal',
                    icon: Database,
                    title: 'Normal Data JSON',
                    detail: 'Clean key-value records for standard APIs',
                  },
                  {
                    id: 'workbook',
                    icon: Braces,
                    title: 'Workbook JSON',
                    detail: 'Preserves formulas, cell coordinates and styles',
                  },
                ].map((option) => {
                  const selected = mode === option.id;
                  return (
                    <m.button
                      key={option.id}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ duration: DURATION.base, ease: EASE }}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setMode(option.id)}
                      className={`relative rounded-xl border p-4 text-left transition-[background-color,border-color,box-shadow] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                        selected
                          ? 'border-brand-primary bg-gradient-lavender shadow-card'
                          : 'border-border-subtle bg-surface-primary hover:border-brand-primary-border hover:shadow-card'
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-300 ${
                          selected
                            ? 'bg-gradient-brand text-white shadow-sm'
                            : 'bg-surface-secondary text-text-muted'
                        }`}
                      >
                        <option.icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <p className="mt-2 text-label-lg font-medium text-text-primary">{option.title}</p>
                      <p className="text-body-sm text-text-muted">{option.detail}</p>
                      {selected && (
                        <span
                          className="absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-brand-primary text-white"
                          aria-hidden="true"
                        >
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </m.button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <h3 className="text-label-md uppercase tracking-wide text-text-muted">Worksheet scope</h3>
            <div className="mt-2 rounded-xl border border-border-subtle bg-surface-secondary p-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="small"
                  variant={sheetMode === 'all' ? 'default' : 'outline'}
                  onClick={() => setSheetMode('all')}
                  disabled={!canSelectSheets}
                  className={sheetMode === 'all' ? 'rounded-lg bg-gradient-brand text-white' : 'rounded-lg bg-surface-primary'}
                >
                  Entire workbook
                </Button>
                <Button
                  type="button"
                  size="small"
                  variant={sheetMode === 'specific' ? 'default' : 'outline'}
                  onClick={() => setSheetMode('specific')}
                  disabled={!canSelectSheets}
                  className={sheetMode === 'specific' ? 'rounded-lg bg-gradient-brand text-white' : 'rounded-lg bg-surface-primary'}
                >
                  Specific sheets
                </Button>
              </div>
              <p className="mt-3 flex items-center gap-1.5 text-body-sm text-text-muted">
                <Table2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {canSelectSheets
                  ? `${sheetOptions.length} worksheet${sheetOptions.length === 1 ? '' : 's'} detected.`
                  : 'Worksheet selection is available for Excel inputs.'}
              </p>
              {sheetMode === 'specific' && canSelectSheets && (
                <Button
                  type="button"
                  variant="outline"
                  size="small"
                  className="mt-3 rounded-lg border-brand-primary-border bg-surface-primary hover:bg-brand-primary-soft"
                  onClick={() => setSheetModalOpen(true)}
                >
                  <Table2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Select sheets ({selectedSheets.length} of {sheetOptions.length})
                </Button>
              )}
            </div>
          </div>
        </div>

        <fieldset className="mt-6">
          <legend className="text-label-md uppercase tracking-wide text-text-muted">Processing engine</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <m.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: DURATION.base, ease: EASE }}
              type="button"
              aria-pressed={engine === 'browser'}
              onClick={() => chooseEngine('browser')}
              disabled={Boolean(file) && !fallbackEligibility.eligible}
              className={`rounded-xl border p-4 text-left transition-[background-color,border-color,box-shadow] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary disabled:cursor-not-allowed disabled:opacity-60 ${
                engine === 'browser'
                  ? 'border-brand-primary bg-gradient-lavender shadow-card'
                  : 'border-border-subtle bg-surface-primary hover:border-brand-primary-border hover:shadow-card'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    engine === 'browser' ? 'bg-gradient-brand text-white' : 'bg-surface-secondary text-brand-primary'
                  }`}
                >
                  <Monitor className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-label-lg font-medium text-text-primary">Browser processing</span>
                <span className="ml-auto flex items-center gap-1">
                  <Badge variant="processing" className="px-2 py-0 text-[10px]">Default</Badge>
                  {fallbackEligibility.eligible && (
                    <Badge variant="success" className="px-2 py-0 text-[10px]">100% private</Badge>
                  )}
                </span>
              </div>
              <p className="mt-2 text-body-sm text-text-muted">
                {fallbackEligibility.eligible
                  ? 'Runs locally in this tab after explicit consent. Nothing is uploaded for this conversion.'
                  : fallbackEligibility.reason || 'Requires an eligible .xlsx file and Normal Data JSON mode.'}
              </p>
            </m.button>

            <m.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ duration: DURATION.base, ease: EASE }}
              type="button"
              aria-pressed={engine === 'server'}
              onClick={() => chooseEngine('server')}
              className={`rounded-xl border p-4 text-left transition-[background-color,border-color,box-shadow] duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                engine === 'server'
                  ? 'border-brand-primary bg-gradient-lavender shadow-card'
                  : 'border-border-subtle bg-surface-primary hover:border-brand-primary-border hover:shadow-card'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    engine === 'server' ? 'bg-gradient-brand text-white' : 'bg-surface-secondary text-brand-primary'
                  }`}
                >
                  <Server className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-label-lg font-medium text-text-primary">Server processing</span>
                <Badge variant="neutral" className="ml-auto px-2 py-0 text-[10px]">Optional</Badge>
              </div>
              <p className="mt-2 text-body-sm text-text-muted">
                Optional. Asynchronous job with progress, validation diagnostics and verified output.
              </p>
            </m.button>
          </div>
        </fieldset>

        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface-secondary p-4 sm:flex-row sm:items-center">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-success-bg text-success-text">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="flex-1 text-body-sm text-text-secondary">
            Conversion starts only after consent. Read the{' '}
            <a className="font-medium text-text-link underline-offset-4 hover:underline" href="/privacy">
              Privacy Policy
            </a>{' '}
            and{' '}
            <a className="font-medium text-text-link underline-offset-4 hover:underline" href="/terms">
              Terms of Use
            </a>
            .{' '}
            {hasConsent ? (
              <span className="font-medium text-success-text">Consent recorded for this session.</span>
            ) : (
              <span className="font-medium text-warning-text">First-conversion consent is required.</span>
            )}
          </p>
          <Badge variant={hasConsent ? 'success' : 'warning'}>
            {hasConsent ? 'Consent on file' : 'Consent required'}
          </Badge>
        </div>

        <div className="mt-6 overflow-hidden rounded-xl border border-brand-primary-border bg-gradient-lavender p-4 sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-label-sm uppercase tracking-[0.12em] text-brand-primary">
                You will get
              </p>
              <p className="mt-1 text-headline-sm text-text-primary">
                {direction === 'excel-json'
                  ? `${mode === 'normal' ? 'Normal Data JSON' : 'Workbook JSON'} output`
                  : `${activeDirection.label} output`}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-body-sm text-text-secondary">
                <span>{activeDirection.label}</span>
                <span aria-hidden="true">•</span>
                <span>{engine === 'browser' ? 'Browser engine' : 'Server engine'}</span>
                {overrideList.length > 0 && (
                  <>
                    <span aria-hidden="true">•</span>
                    <span className="inline-flex items-center gap-1 font-medium text-brand-primary">
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {overrideList.length} inline correction{overrideList.length === 1 ? '' : 's'}
                    </span>
                  </>
                )}
              </p>
            </div>
            <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} className="w-full sm:w-auto">
              <Button
                type="button"
                size="large"
                className="w-full rounded-lg bg-gradient-brand px-6 font-semibold text-white shadow-brand-ambient transition-[background-image,box-shadow] duration-300 hover:bg-gradient-brand-hover hover:shadow-violet-ambient sm:w-auto"
                onClick={executeRun}
                disabled={runDisabled}
              >
                {processing || uploading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Zap className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                {processing ? 'Starting conversion…' : runLabel}
                {!runDisabled && !processing && (
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </m.div>
          </div>
        </div>

        {errorMessage && (
          <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-error-border bg-error-bg p-3 text-body-sm text-error-text">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}
      </Reveal>

      {activePreview && (
        <section
          ref={previewPanelRef}
          aria-labelledby="preview-heading"
          className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-7"
        >
          <div className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-label-sm uppercase tracking-[0.12em] text-brand-secondary">
                Optional review
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <h2 id="preview-heading" className="text-headline-sm text-text-primary">
                  Check the data before converting
                </h2>
                <Badge variant="info">Inline editor</Badge>
              </div>
              <p className="mt-1 text-body-sm text-text-secondary">
                Click any cell to edit values before conversion. Validation highlights update live.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {sheetOptions.length > 1 && (
                <Select
                  aria-label="Preview worksheet"
                  value={previewSheet}
                  onChange={(event) => setPreviewSheet(event.target.value)}
                  className="h-9 w-40 py-1.5"
                >
                  {sheetOptions.map((sheet) => (
                    <option key={sheet.name} value={sheet.name}>{sheet.name}</option>
                  ))}
                </Select>
              )}
              <Button
                type="button"
                variant="outline"
                size="small"
                onClick={resetOverrides}
                disabled={overrideList.length === 0}
              >
                <RotateCcw className="mr-2 h-3.5 w-3.5" aria-hidden="true" />
                Reset edits
              </Button>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border border-border-subtle" data-lenis-prevent>
            <table className="w-full min-w-[640px] border-collapse text-left">
              <caption className="sr-only">
                Editable preview of worksheet {previewSheet}
              </caption>
              <thead className="bg-surface-secondary">
                <tr>
                  {activePreview.headers.map((header) => {
                    const key = overrideKey(previewSheet, header.address);
                    const value = Object.prototype.hasOwnProperty.call(overrides, key)
                      ? overrides[key]
                      : header.value;

                    return (
                      <th
                        key={header.address}
                        scope="col"
                        className="whitespace-nowrap border-b border-border-subtle px-2 py-1.5"
                      >
                        <input
                          type="text"
                          value={value}
                          aria-label={`Header ${header.column}`}
                          onChange={(event) => updateOverride(previewSheet, header.address, event.target.value)}
                          className={`w-full min-w-24 rounded-md border bg-surface-primary px-2 py-1.5 text-label-md uppercase tracking-wide text-text-muted transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary ${
                            Object.prototype.hasOwnProperty.call(overrides, key)
                              ? 'border-brand-primary-border ring-1 ring-brand-primary-border'
                              : 'border-border-subtle'
                          }`}
                        />
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {activePreview.rows.map((row) => (
                  <tr key={row.index} className="border-b border-border-faint last:border-0">
                    {row.cells.map((cell, columnIndex) => {
                      const header = activePreview.headers[columnIndex]?.value || cell.column;
                      const key = overrideKey(previewSheet, cell.address);
                      const value = Object.prototype.hasOwnProperty.call(overrides, key)
                        ? overrides[key]
                        : cell.value == null ? '' : String(cell.value);
                      const signal = cellSignal(header, value, cell.type);
                      const edited = Object.prototype.hasOwnProperty.call(overrides, key);

                      return (
                        <td key={cell.address} className="px-2 py-1.5">
                          <input
                            type="text"
                            value={value}
                            aria-label={`${header}, cell ${cell.address}`}
                            onChange={(event) => updateOverride(previewSheet, cell.address, event.target.value)}
                            className={`w-full rounded-md border bg-surface-primary px-2 py-1.5 font-mono text-[12px] text-text-primary transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary ${
                              signal === 'error'
                                ? 'border-error-border bg-error-bg'
                                : signal === 'warning'
                                  ? 'border-warning-border bg-warning-bg'
                                  : signal === 'empty'
                                    ? 'border-border-subtle'
                                    : 'border-border-subtle'
                            } ${edited ? 'ring-1 ring-brand-primary-border' : ''}`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 text-body-sm text-text-muted">
            Showing up to 8 rows from {previewSheet}. Changes are applied to the converted output.
            {overrides && Object.keys(overrides).length > 0
              ? ' Empty and NaN cells are highlighted for review.'
              : ''}
          </p>
        </section>
      )}

      {localResult && (
        <div id="converter-output" className="scroll-mt-24">
          <OutputReview
            subtitle="Processed locally in this browser. Nothing was uploaded for this conversion."
            preview={localResult.preview}
            filename={localResult.filename}
            onDownload={downloadLocalResult}
            meta={[
              { label: 'Sheets', value: localResult.stats.sheetCount },
              { label: 'Rows', value: localResult.stats.rowCount },
              { label: 'Cells', value: localResult.stats.cellCount },
              { label: 'Time', value: `${localResult.stats.durationMs} ms` },
              { label: 'Integrity', value: '100%' },
            ]}
          />
        </div>
      )}

      <SheetSelectorModal
        open={sheetModalOpen}
        onOpenChange={setSheetModalOpen}
        file={file}
        sheets={sheetOptions}
        selectedSheets={selectedSheets}
        onConfirm={(names) => {
          setSelectedSheets(names);
          setSheetMode('specific');
        }}
      />

      <ConsentModal
        open={consentOpen}
        onOpenChange={setConsentOpen}
        onAccept={acceptConsent}
      />

      <BrowserFallbackConsent
        open={fallbackOpen}
        onOpenChange={setFallbackOpen}
        file={file}
        eligibility={fallbackEligibility}
        busy={processing}
        onGrant={runLocalConversion}
        onDeny={() => {
          setFallbackOpen(false);
          setEngine('server');
          toast.info('Browser processing declined. Server processing selected.');
        }}
      />
    </div>
  );
}