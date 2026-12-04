'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import type { AnalyzeSubmissionInput } from '@/features/analysis/api-client';
import {
  FILE_INPUT_ACCEPT,
  formatFileBytes,
  validateClientAttachments,
} from '@/shared/validation/client-attachments';
import { REQUEST_LIMITS } from '@/shared/validation/limits';

const SAMPLE_SCENARIOS = [
  {
    id: 'flash-flood',
    label: 'Flash Flood Warning',
    description: 'Rapidly rising floodwater near residential streets',
    text: 'A community reports rapidly rising floodwater near residential streets. Emergency evacuation information is circulating, but the source and affected area need verification.',
    locationHint: 'Austin, TX, United States',
  },
  {
    id: 'medical-emergency',
    label: 'Medical Emergency',
    description: 'Potentially life-threatening emergency in public',
    text: 'A person reports severe chest pain and difficulty breathing at a public transit station. Immediate professional emergency assistance is required.',
    locationHint: 'Downtown Transit Station',
  },
  {
    id: 'civic-hazard',
    label: 'Unverified Civic Hazard',
    description: 'Dangerous road obstruction with unverified details',
    text: 'Residents report a downed utility line and debris blocking a major public road. The exact location and safety status remain unverified.',
    locationHint: 'Oak Street',
  },
] as const;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export interface SituationSubmissionFormProps {
  isSubmitting: boolean;
  onSubmit: (input: AnalyzeSubmissionInput) => void;
  onCancel?: () => void;
}

export function SituationSubmissionForm({
  isSubmitting,
  onSubmit,
  onCancel,
}: SituationSubmissionFormProps) {
  const formId = useId();
  const textId = `${formId}-text`;
  const transcriptId = `${formId}-transcript`;
  const locationId = `${formId}-location`;
  const fileInputId = `${formId}-files`;
  const fileHelpId = `${formId}-files-help`;
  const errorId = `${formId}-error`;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const [text, setText] = useState('');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [userLocationHint, setUserLocationHint] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  function applySampleScenario(sample: (typeof SAMPLE_SCENARIOS)[number]) {
    setText(sample.text);
    setUserLocationHint(sample.locationHint);
    setValidationError(null);
  }

  function toggleVoiceInput() {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setVoiceStatus('Voice recognition stopped. You can edit the transcript below.');
      return;
    }

    const SpeechRec = getSpeechRecognitionConstructor();
    if (!SpeechRec) {
      setVoiceStatus(
        'Live browser speech recognition is not supported in this browser. You can type/paste a transcript or upload an audio file.',
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = 'en-US';

      recognition.onresult = (event) => {
        const chunks: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result?.isFinal && result[0]?.transcript) {
            chunks.push(result[0].transcript.trim());
          }
        }
        if (chunks.length > 0) {
          setVoiceTranscript((prev) =>
            prev.trim().length > 0
              ? `${prev.trim()} ${chunks.join(' ')}`
              : chunks.join(' '),
          );
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceStatus(
            'Microphone permission was denied. Allow microphone access or type/paste a transcript manually.',
          );
        } else {
          setVoiceStatus(
            `Voice recognition error (${event.error}). You can retry or edit the transcript manually.`,
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
      setVoiceStatus('Listening via browser microphone... Click "Stop listening" when finished.');
    } catch {
      setIsListening(false);
      setVoiceStatus('Unable to start browser speech recognition. Please type or upload audio.');
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length === 0) {
      return;
    }

    const merged = [...files, ...selected];
    const check = validateClientAttachments(merged);
    if (!check.valid) {
      setValidationError(check.errorMessage);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    setValidationError(null);
    setFiles(merged);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleRemoveFile(index: number) {
    const next = files.filter((_, i) => i !== index);
    setFiles(next);
    const check = validateClientAttachments(next);
    setValidationError(check.valid ? null : check.errorMessage);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmedText = text.trim();
    const trimmedTranscript = voiceTranscript.trim();
    const trimmedLocation = userLocationHint.trim();

    if (
      trimmedText.length === 0 &&
      trimmedTranscript.length === 0 &&
      files.length === 0
    ) {
      setValidationError(
        'Provide a situation description, a voice transcript, or at least one supported attachment.',
      );
      return;
    }

    if (trimmedText.length > REQUEST_LIMITS.maxTextLength) {
      setValidationError(
        `Situation description exceeds ${REQUEST_LIMITS.maxTextLength.toLocaleString()} characters.`,
      );
      return;
    }

    if (trimmedTranscript.length > REQUEST_LIMITS.maxTranscriptLength) {
      setValidationError(
        `Voice transcript exceeds ${REQUEST_LIMITS.maxTranscriptLength.toLocaleString()} characters.`,
      );
      return;
    }

    if (trimmedLocation.length > REQUEST_LIMITS.maxLocationHintLength) {
      setValidationError(
        `Location hint exceeds ${REQUEST_LIMITS.maxLocationHintLength} characters.`,
      );
      return;
    }

    const fileCheck = validateClientAttachments(files);
    if (!fileCheck.valid) {
      setValidationError(fileCheck.errorMessage);
      return;
    }

    setValidationError(null);
    onSubmit({
      text: trimmedText || undefined,
      voiceTranscript: trimmedTranscript || undefined,
      userLocationHint: trimmedLocation || undefined,
      files,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-describedby={validationError ? errorId : undefined}
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="border-b border-slate-100 pb-4">
        <h2 className="text-lg font-semibold text-slate-900">
          Submit Real-World Situation
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Provide text, an editable voice transcript, or supported files. All
          inputs are validated server-side before analysis.
        </p>
      </div>

      <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          Try a sample scenario (populates form without submitting)
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SAMPLE_SCENARIOS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={isSubmitting}
              onClick={() => applySampleScenario(sample)}
              title={sample.description}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus:outline-2 focus:outline-offset-2 focus:outline-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {validationError ? (
        <div
          id={errorId}
          role="alert"
          className="mt-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {validationError}
        </div>
      ) : null}

      <div className="mt-5 space-y-5">
        <div>
          <label
            htmlFor={textId}
            className="block text-sm font-medium text-slate-900"
          >
            Situation description
          </label>
          <p className="mt-0.5 text-xs text-slate-600">
            Describe what is happening (weather, traffic, civic/utility issue,
            health safety note, or public alert). Max{' '}
            {REQUEST_LIMITS.maxTextLength.toLocaleString()} characters.
          </p>
          <textarea
            id={textId}
            name="text"
            rows={4}
            maxLength={REQUEST_LIMITS.maxTextLength}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={isSubmitting}
            placeholder="Example: Flash flood advisory on Oak Ave, water rising near downed utility line..."
            className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-2 focus:outline-offset-1 focus:outline-slate-800 disabled:bg-slate-100"
          />
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={transcriptId}
              className="block text-sm font-medium text-slate-900"
            >
              Voice or call transcript (optional)
            </label>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={toggleVoiceInput}
              aria-pressed={isListening}
              className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 focus:outline-2 focus:outline-offset-2 focus:outline-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isListening ? 'Stop listening' : 'Start voice input'}
            </button>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Paste, edit, or dictate a transcript using your browser microphone. Max{' '}
            {REQUEST_LIMITS.maxTranscriptLength.toLocaleString()} characters.
          </p>
          {voiceStatus ? (
            <p
              role="status"
              aria-live="polite"
              className="mt-1 text-xs text-slate-700"
            >
              {voiceStatus}
            </p>
          ) : null}
          <textarea
            id={transcriptId}
            name="voiceTranscript"
            rows={3}
            maxLength={REQUEST_LIMITS.maxTranscriptLength}
            value={voiceTranscript}
            onChange={(e) => setVoiceTranscript(e.target.value)}
            disabled={isSubmitting}
            placeholder="Optional editable transcript..."
            className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-2 focus:outline-offset-1 focus:outline-slate-800 disabled:bg-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor={locationId}
            className="block text-sm font-medium text-slate-900"
          >
            Location hint (optional, unverified)
          </label>
          <p className="mt-0.5 text-xs text-slate-600">
            City, region, or street context. Treated as an unverified user hint
            only (max {REQUEST_LIMITS.maxLocationHintLength} characters).
          </p>
          <input
            id={locationId}
            name="userLocationHint"
            type="text"
            maxLength={REQUEST_LIMITS.maxLocationHintLength}
            value={userLocationHint}
            onChange={(e) => setUserLocationHint(e.target.value)}
            disabled={isSubmitting}
            placeholder="Example: Austin, Texas, USA"
            className="mt-2 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-700 focus:outline-2 focus:outline-offset-1 focus:outline-slate-800 disabled:bg-slate-100"
          />
        </div>

        <div>
          <label
            htmlFor={fileInputId}
            className="block text-sm font-medium text-slate-900"
          >
            Attachments (optional)
          </label>
          <p id={fileHelpId} className="mt-0.5 text-xs text-slate-600">
            Accepted formats: JPEG, PNG, WEBP images; PDF documents; WAV, MP3,
            OGG, WEBM audio. Up to {REQUEST_LIMITS.maxAttachments} files,{' '}
            {formatFileBytes(REQUEST_LIMITS.maxAttachmentBytes)} each (10 MB
            total request limit). Server magic-byte validation is authoritative.
          </p>
          <input
            ref={fileInputRef}
            id={fileInputId}
            name="attachments"
            type="file"
            multiple
            accept={FILE_INPUT_ACCEPT}
            onChange={handleFileChange}
            disabled={isSubmitting}
            aria-describedby={fileHelpId}
            className="mt-2 block w-full cursor-pointer rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-800 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-slate-800 focus:outline-2 focus:outline-offset-1 focus:outline-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          />

          {files.length > 0 ? (
            <ul
              aria-label="Selected attachments"
              className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-slate-50"
            >
              {files.map((file, idx) => (
                <li
                  key={`${file.name}-${file.size}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-900">
                      {file.name}
                    </p>
                    <p className="text-xs text-slate-600">
                      {file.type || 'Declared type omitted'} ·{' '}
                      {formatFileBytes(file.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveFile(idx)}
                    disabled={isSubmitting}
                    aria-label={`Remove ${file.name}`}
                    className="min-h-9 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus:outline-2 focus:outline-offset-1 focus:outline-slate-800 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 focus:outline-2 focus:outline-offset-2 focus:outline-slate-900 disabled:cursor-not-allowed disabled:bg-slate-500"
        >
          {isSubmitting ? 'Analyzing submission...' : 'Generate Action Plan'}
        </button>

        {isSubmitting && onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus:outline-2 focus:outline-offset-2 focus:outline-slate-800"
          >
            Cancel request
          </button>
        ) : null}
      </div>
    </form>
  );
}
