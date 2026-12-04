import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SituationSubmissionForm } from '@/features/submission/SituationSubmissionForm';
import { REQUEST_LIMITS } from '@/shared/validation/limits';

describe('SituationSubmissionForm', () => {
  it('supports text-only, transcript-only, attachment-only, and mixed submissions', () => {
    const onSubmit = vi.fn();
    render(
      <SituationSubmissionForm isSubmitting={false} onSubmit={onSubmit} />,
    );

    const textArea = screen.getByLabelText(/situation description/i);
    const transcriptArea = screen.getByLabelText(/voice or call transcript/i);
    const locationInput = screen.getByLabelText(/location hint/i);

    fireEvent.change(textArea, { target: { value: 'Power line down.' } });
    fireEvent.change(transcriptArea, { target: { value: 'Sparks seen.' } });
    fireEvent.change(locationInput, { target: { value: 'Austin, TX' } });

    const fileInput = screen.getByLabelText(/attachments/i) as HTMLInputElement;
    const pngFile = new File([new Uint8Array([0x89, 0x50])], 'pole.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    expect(screen.getByText('pole.png')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /generate action plan/i }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      text: 'Power line down.',
      voiceTranscript: 'Sparks seen.',
      userLocationHint: 'Austin, TX',
      files: [pngFile],
    });
  });

  it('rejects empty submission, unsupported formats, oversized files, and excess count', () => {
    const onSubmit = vi.fn();
    render(
      <SituationSubmissionForm isSubmitting={false} onSubmit={onSubmit} />,
    );

    // Empty submission
    fireEvent.click(screen.getByRole('button', { name: /generate action plan/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least one supported/i);
    expect(onSubmit).not.toHaveBeenCalled();

    const fileInput = screen.getByLabelText(/attachments/i) as HTMLInputElement;

    // Unsupported format
    const exeFile = new File([new Uint8Array([0x4d, 0x5a])], 'bad.exe', {
      type: 'application/x-msdownload',
    });
    fireEvent.change(fileInput, { target: { files: [exeFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/not a supported format/i);

    // Oversized file (> 6 MB)
    const hugeFile = new File(
      [new Uint8Array(REQUEST_LIMITS.maxAttachmentBytes + 1)],
      'huge.png',
      { type: 'image/png' },
    );
    fireEvent.change(fileInput, { target: { files: [hugeFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/per-file limit/i);

    // Exceed max attachment count (> 5)
    const sixFiles = Array.from({ length: 6 }, (_, i) =>
      new File([new Uint8Array([0x89, 0x50])], `f${i}.png`, { type: 'image/png' }),
    );
    fireEvent.change(fileInput, { target: { files: sixFiles } });
    expect(screen.getByRole('alert')).toHaveTextContent(/at most 5 files/i);
  });

  it('allows removing an attached file and prevents duplicate submission while loading', () => {
    const onSubmit = vi.fn();
    const { rerender } = render(
      <SituationSubmissionForm isSubmitting={false} onSubmit={onSubmit} />,
    );

    const fileInput = screen.getByLabelText(/attachments/i) as HTMLInputElement;
    const pdf = new File([new Uint8Array([0x25, 0x50])], 'alert.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [pdf] } });
    expect(screen.getByText('alert.pdf')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /remove alert\.pdf/i }));
    expect(screen.queryByText('alert.pdf')).not.toBeInTheDocument();

    rerender(
      <SituationSubmissionForm isSubmitting={true} onSubmit={onSubmit} />,
    );
    const submitBtn = screen.getByRole('button', { name: /analyzing submission/i });
    expect(submitBtn).toBeDisabled();
  });

  it('populates form fields from one-click sample scenarios without auto-submitting', () => {
    const onSubmit = vi.fn();
    render(<SituationSubmissionForm isSubmitting={false} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Flash Flood Warning' }));
    expect(
      (screen.getByLabelText(/situation description/i) as HTMLTextAreaElement).value,
    ).toContain('floodwater');
    expect(
      (screen.getByLabelText(/location hint/i) as HTMLInputElement).value,
    ).toBe('Austin, TX, United States');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Medical Emergency' }));
    expect(
      (screen.getByLabelText(/situation description/i) as HTMLTextAreaElement).value,
    ).toContain('chest pain');

    fireEvent.click(screen.getByRole('button', { name: 'Unverified Civic Hazard' }));
    expect(
      (screen.getByLabelText(/situation description/i) as HTMLTextAreaElement).value,
    ).toContain('downed utility line');
  });

  it('handles unsupported browser Web Speech API gracefully when clicking Start voice input', () => {
    const onSubmit = vi.fn();
    render(<SituationSubmissionForm isSubmitting={false} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: /start voice input/i }));
    expect(screen.getByRole('status')).toHaveTextContent(
      /not supported in this browser/i,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
