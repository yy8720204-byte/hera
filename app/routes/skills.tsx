import type { MetaFunction } from '@remix-run/node';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { useNavigate } from '@remix-run/react';
import { toast } from 'react-toastify';
import { RequireAuth } from '~/components/layout/AppShell';
import { SettingsShell } from '~/components/layout/SettingsShell';
import { apiJson } from '~/lib/auth';

export const meta: MetaFunction = () => [{ title: 'Skills library — Hera AI' }];

interface Skill {
  id: string;
  name: string;
  description: string;
  category: string;
  prompt: string;
  enabled: boolean;
  createdAt?: string;
}

const BUILT_IN_SKILLS: Skill[] = [
  {
    id: 'builtin-react',
    name: 'React app scaffold',
    description: 'Start a modern React + Vite application with routing and clean component structure.',
    category: 'Starter',
    prompt: 'Build a responsive React + Vite app with a clean component structure, routing, and polished styling.',
    enabled: true,
  },
  {
    id: 'builtin-landing',
    name: 'Landing page',
    description: 'Create a high-converting marketing page with hero, features, pricing and contact form.',
    category: 'Website',
    prompt:
      'Build a modern responsive landing page with a hero section, features grid, pricing section and contact form.',
    enabled: true,
  },
  {
    id: 'builtin-dashboard',
    name: 'Admin dashboard',
    description: 'Build a data-rich dashboard with sidebar navigation, tables, filters and summary cards.',
    category: 'App',
    prompt:
      'Build a dark admin dashboard with a sidebar, summary stat cards, searchable table, filters and responsive mobile layout.',
    enabled: true,
  },
  {
    id: 'builtin-refactor',
    name: 'Fix & improve',
    description: 'Ask Hera to inspect the current project, fix errors and improve accessibility.',
    category: 'Maintenance',
    prompt: 'Review the current project for bugs and accessibility issues, fix them, and explain what changed.',
    enabled: true,
  },
];

function SkillsContent({ user }: { user: User }) {
  const navigate = useNavigate();
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Custom');
  const [prompt, setPrompt] = useState('');
  const [importJson, setImportJson] = useState('');
  const [selected, setSelected] = useState<Skill | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);

    try {
      const data = await apiJson<{ skills: Skill[] }>('/api/skills');
      setSkills(data.skills);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not load skills.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);

    try {
      await apiJson('/api/skills', {
        method: 'POST',
        body: JSON.stringify({
          intent: 'create',
          name,
          description,
          category,
          prompt,
          importJson: importJson || undefined,
        }),
      });
      setName('');
      setDescription('');
      setPrompt('');
      setImportJson('');
      setShowAdd(false);
      toast.success('Skill added.');
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not add the skill.');
    } finally {
      setSaving(false);
    }
  };

  const toggleSkill = async (skill: Skill) => {
    try {
      await apiJson('/api/skills', {
        method: 'POST',
        body: JSON.stringify({ intent: 'update', id: skill.id, enabled: !skill.enabled }),
      });
      setSkills((current) =>
        current.map((item) => (item.id === skill.id ? { ...item, enabled: !item.enabled } : item)),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the skill.');
    }
  };

  const deleteSkill = async (skill: Skill) => {
    if (!window.confirm(`Delete skill "${skill.name}"?`)) {
      return;
    }

    try {
      await apiJson('/api/skills', { method: 'POST', body: JSON.stringify({ intent: 'delete', id: skill.id }) });
      setSkills((current) => current.filter((item) => item.id !== skill.id));
      toast.success('Skill deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the skill.');
    }
  };

  const useSkill = (skill: Skill) => {
    try {
      sessionStorage.setItem('hera_pending_prompt', skill.prompt);
    } catch {
      // ignore
    }
    navigate('/');
    toast.info(`Loaded "${skill.name}" into the home prompt box.`);
  };

  const enabledSkills = [...BUILT_IN_SKILLS, ...skills].filter((s) => s.enabled);

  return (
    <SettingsShell user={user} active="/skills">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-white">Skills library</h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Reusable prompt skills saved to your account. Load a skill into the home prompt box or manage your own.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="self-start px-4 py-2 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium border-0 cursor-pointer hera-btn-glow"
          >
            {showAdd ? 'Cancel' : '+ Add skill'}
          </button>
        </div>

        {showAdd && (
          <form onSubmit={handleCreate} className="mt-6 rounded-xl border border-[#292929] bg-[#151515] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">Create or import a skill</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Skill name"
                className="px-3 py-2 rounded-lg bg-[#101010] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
              />
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Category"
                className="px-3 py-2 rounded-lg bg-[#101010] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short description"
                className="px-3 py-2 rounded-lg bg-[#101010] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
              />
            </div>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="Prompt template..."
              className="w-full px-3 py-2 rounded-lg bg-[#101010] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
            />
            <textarea
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
              rows={2}
              placeholder="Optional: import skill JSON ({ name, description, category, prompt })"
              className="w-full px-3 py-2 rounded-lg bg-[#101010] border border-[#292929] text-xs font-mono text-white placeholder:text-[#A1A1AA] outline-none focus:border-[#168BFF]"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium border-0 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save skill'}
            </button>
          </form>
        )}

        <div className="mt-8">
          <h2 className="text-sm font-semibold text-white">Starter skills</h2>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {BUILT_IN_SKILLS.map((skill) => (
              <div key={skill.id} className="rounded-xl border border-[#292929] bg-[#151515] p-4 hera-card-hover">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-white">{skill.name}</div>
                    <div className="text-[11px] text-[#168BFF]">{skill.category}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => useSkill(skill)}
                    className="px-2.5 py-1 rounded-lg bg-[#168BFF]/15 text-[#168BFF] text-xs border-0 cursor-pointer hover:bg-[#168BFF]/25"
                  >
                    Use
                  </button>
                </div>
                <p className="mt-2 text-xs text-[#A1A1AA]">{skill.description}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-8">
          <h2 className="text-sm font-semibold text-white">Your skills</h2>
          {loading ? (
            <div className="mt-3 h-24 rounded-xl hera-skeleton" />
          ) : skills.length === 0 ? (
            <div className="mt-3 rounded-xl border border-dashed border-[#292929] p-8 text-center text-sm text-[#A1A1AA]">
              No custom skills yet. Add one above to reuse your best prompts.
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              {skills.map((skill) => (
                <div key={skill.id} className="rounded-xl border border-[#292929] bg-[#151515] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium text-white">{skill.name}</div>
                      <div className="text-[11px] text-[#168BFF]">{skill.category}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => useSkill(skill)}
                        className="px-2.5 py-1 rounded-lg text-xs border-0 bg-[#168BFF]/15 text-[#168BFF] cursor-pointer"
                      >
                        Use
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelected(skill)}
                        className="px-2.5 py-1 rounded-lg text-xs border border-[#292929] bg-transparent text-[#A1A1AA] hover:text-white cursor-pointer"
                      >
                        Details
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSkill(skill)}
                        className="px-2.5 py-1 rounded-lg text-xs border border-[#292929] bg-transparent text-[#A1A1AA] hover:text-white cursor-pointer"
                      >
                        {skill.enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSkill(skill)}
                        className="px-2.5 py-1 rounded-lg text-xs border-0 bg-transparent text-red-400 hover:bg-red-500/10 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-[#A1A1AA]">{skill.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 text-xs text-[#A1A1AA]">
          {enabledSkills.length} enabled skill{enabledSkills.length === 1 ? '' : 's'} available.
        </div>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[#292929] bg-[#151515] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">{selected.name}</h3>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="bg-transparent border-0 text-[#A1A1AA] text-2xl cursor-pointer"
              >
                ×
              </button>
            </div>
            <p className="mt-2 text-sm text-[#A1A1AA]">{selected.description}</p>
            <pre className="mt-4 whitespace-pre-wrap rounded-lg border border-[#292929] bg-[#101010] p-4 text-xs text-white/85">
              {selected.prompt}
            </pre>
            <button
              type="button"
              onClick={() => {
                useSkill(selected);
                setSelected(null);
              }}
              className="mt-4 px-4 py-2 rounded-lg bg-[#168BFF] hover:bg-[#0B63F6] text-white text-sm font-medium border-0 cursor-pointer"
            >
              Use this skill
            </button>
          </div>
        </div>
      )}
    </SettingsShell>
  );
}

export default function SkillsRoute() {
  return <RequireAuth>{(user) => <SkillsContent user={user} />}</RequireAuth>;
}
