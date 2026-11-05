import React from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Paperclip,
  Plug,
  type LucideIcon,
} from 'lucide-react';
import type { PluginRecord } from '@/context/PluginContext';

export interface SelectedPlugin {
  id: string;
  name: string;
}

interface AttachmentAction {
  id: 'camera' | 'photos' | 'files' | 'plugins';
  label: string;
  icon: LucideIcon;
}

interface AttachmentMenuProps {
  open: boolean;
  onChooseCamera: () => void;
  onChoosePhotos: () => void;
  onChooseFiles: () => void;
  isAuthenticated: boolean;
  plugins: PluginRecord[];
  pluginsLoading: boolean;
  selectedPlugins: SelectedPlugin[];
  onTogglePluginPicker: () => void;
  pluginPickerOpen: boolean;
  onTogglePlugin: (plugin: SelectedPlugin) => void;
}

const actions: AttachmentAction[] = [
  { id: 'camera', label: 'Camera', icon: Camera },
  { id: 'photos', label: 'Photos', icon: ImagePlus },
  { id: 'files', label: 'Files', icon: Paperclip },
  { id: 'plugins', label: 'Plugins', icon: Plug },
];

const AttachmentMenu: React.FC<AttachmentMenuProps> = ({
  open,
  onChooseCamera,
  onChoosePhotos,
  onChooseFiles,
  isAuthenticated,
  plugins,
  pluginsLoading,
  selectedPlugins,
  onTogglePluginPicker,
  pluginPickerOpen,
  onTogglePlugin,
}) => {
  if (!open) return null;

  const actionHandlers: Record<AttachmentAction['id'], () => void> = {
    camera: onChooseCamera,
    photos: onChoosePhotos,
    files: onChooseFiles,
    plugins: onTogglePluginPicker,
  };
  const installedPlugins = plugins.filter(
    (plugin) => plugin.status === 'installed',
  );
  const isDisabled = !isAuthenticated;

  return (
    <div className="absolute bottom-full left-0 z-50 mb-3 w-64 overflow-hidden rounded-2xl border border-white/10 bg-[#121212] p-2 shadow-2xl shadow-gray-800">
      {actions.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          onClick={actionHandlers[id]}
          disabled={isDisabled}
          title={isDisabled ? 'Sign in to use attachments and plugins' : label}
          aria-expanded={id === 'plugins' ? pluginPickerOpen : undefined}
          className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition ${
            isDisabled
              ? 'cursor-not-allowed text-white/40'
              : 'text-white hover:bg-white/10'
          }`}
        >
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-full ${
              isDisabled ? 'bg-white/5' : 'bg-white/10'
            }`}
          >
            <Icon size={20} />
          </span>
          <span>{label}</span>
          {id === 'plugins' && selectedPlugins.length > 0 && (
            <span className="ml-auto rounded-full bg-blue-500/20 px-2 py-0.5 text-xs text-blue-100">
              {selectedPlugins.length}
            </span>
          )}
        </button>
      ))}

      {isDisabled && (
        <p className="px-3 pb-2 pt-1 text-xs text-white/45">
          Sign in to use attachments and plugins.
        </p>
      )}

      {pluginPickerOpen && (
        <div className="mt-1 max-h-48 overflow-y-auto border-t border-white/10 pt-2">
          {!isAuthenticated ? (
            <p className="px-3 py-2 text-xs text-white/55">
              Sign in to use your installed plugins.
            </p>
          ) : pluginsLoading ? (
            <p className="px-3 py-2 text-xs text-white/55">
              Loading plugins…
            </p>
          ) : installedPlugins.length === 0 ? (
            <p className="px-3 py-2 text-xs text-white/55">
              No installed plugins available.
            </p>
          ) : (
            installedPlugins.map((plugin) => {
              const id = String(plugin._id || plugin.id || '');
              if (!id) return null;
              const isSelected = selectedPlugins.some(
                (selected) => selected.id === id,
              );

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTogglePlugin({ id, name: plugin.name })}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-white/85 hover:bg-white/10"
                >
                  <span className="truncate">{plugin.name}</span>
                  {isSelected && (
                    <Check
                      aria-label="Selected"
                      className="ml-2 h-4 w-4 shrink-0 text-blue-300"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export default AttachmentMenu;
