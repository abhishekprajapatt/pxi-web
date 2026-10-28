'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Folder, X } from 'lucide-react';

export interface ProjectFormValues {
  name: string;
  description: string;
  summary: string;
  status: 'draft' | 'active' | 'archived';
  tags: string;
}

interface ProjectFormProps {
  initialValues?: Partial<ProjectFormValues>;
  onSubmit?: (values: ProjectFormValues) => Promise<void> | void;
  onCancel?: () => void;
  submitLabel?: string;
  disabled?: boolean;
  modal?: boolean;
  modalTitle?: string;
}

const defaultValues: ProjectFormValues = {
  name: '',
  description: '',
  summary: '',
  status: 'draft',
  tags: '',
};

export function ProjectForm({
  initialValues,
  onSubmit,
  onCancel,
  submitLabel = 'Save project',
  disabled = false,
  modal = false,
  modalTitle = 'Create a project',
}: ProjectFormProps) {
  const [values, setValues] = useState<ProjectFormValues>({
    ...defaultValues,
    ...initialValues,
  });

  const handleChange = (
    event: ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >,
  ) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onSubmit) {
      return;
    }
    await onSubmit({
      ...values,
      summary: values.description,
      tags: '',
    });
  };

  return (
    <div
      className={
        modal
          ? 'fixed inset-0 z-[100] flex items-center justify-center bg-black/10 px-4'
          : 'contents'
      }
      role={modal ? 'dialog' : undefined}
      aria-modal={modal || undefined}
      aria-labelledby={modal ? 'project-form-title' : undefined}
    >
      <div
        className={
          modal
            ? 'w-full max-w-xl rounded-[1.75rem] border border-white/10 bg-black p-6 shadow-2xl'
            : 'contents'
        }
      >
        {modal && (
          <div className="mb-6 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            <Folder className="h-5 w-5 text-slate-400" />
            <h2 id="project-form-title" className="font-head text-3xl text-white">
              {modalTitle}
            </h2>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="justify-self-end rounded-lg p-2 text-white/50 transition hover:bg-white/5 hover:text-white"
                aria-label="Close dialog"
                disabled={disabled}
              >
                <X size={18} />
              </button>
            )}
            {!onCancel && <span />}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-5">
            <label className="block space-y-2 text-base font-medium text-white/90">
              <span>What are you working on?</span>
              <input
                name="name"
                value={values.name}
                onChange={handleChange}
                placeholder="Name your project"
                autoFocus
                className="w-full rounded-xl border border-white/15 bg-white/[0.07] px-4 py-3 text-base text-white outline-none transition placeholder:text-white/40 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                required
              />
            </label>

            <label className="block space-y-2 text-base font-medium text-white/90">
              <span>What are you trying to achieve?</span>
              <textarea
                name="description"
                value={values.description}
                onChange={handleChange}
                rows={4}
                placeholder="Describe your project, goals, subject, etc..."
                className="w-full resize-y rounded-xl border border-white/15 bg-white/[0.07] px-4 py-3 text-base text-white outline-none transition placeholder:text-white/40 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
            </label>
          </div>

          <div className="flex justify-end gap-3">
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl bg-white/10 px-4 py-2 text-sm font-medium text-white/85 transition hover:bg-white/15"
                disabled={disabled}
              >
                Cancel
              </button>
            ) : null}
            <button
              type="submit"
              className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={disabled}
            >
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
