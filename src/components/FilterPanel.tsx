import React, { useState, useEffect } from 'react';
import {
  Flame,
  Target,
  RotateCcw,
  Save,
  ChevronDown,
  ChevronUp,
  Search,
  CheckSquare,
  Square,
  AlertCircle,
  Plus,
  Minus,
  SlidersHorizontal,
  Trash2 // 👈 NUEVO ICONO IMPORTADO
} from 'lucide-react';
import { FilterPreset, FilterSettings, MarketType } from '../types/index.ts';

interface FilterPanelProps {
  filters: FilterSettings;
  onChange: (updated: FilterSettings) => void;
  onReset: () => void;
  presets: FilterPreset[];
  onSavePreset: (name: string) => void;
  onLoadPreset: (preset: FilterPreset) => void;
  onDeletePreset: (presetId: string) => void;
  matchingCount: number;
  totalGamesCount: number;
  availableTeams: string[];
  theme?: 'dark' | 'light';
}

const MARKET_LABELS: { type: MarketType; label: string }[] = [
  { type: 'MONEYLINE', label: 'Moneyline' },
  { type: 'SPREAD', label: 'Hándicap' },
  { type: 'TOTAL', label: 'Total Puntos' },
  { type: 'TEAM_TOTAL', label: 'Totales Equipo' },
  { type: 'QUARTERS_HALVES', label: 'Cuartos/Mitades' },
  { type: 'PLAYER_PROPS', label: 'Player Props' },
  { type: 'TEAM_PROPS', label: 'Team Props' }
];

export const FilterPanel: React.FC<FilterPanelProps> = ({
  filters,
  onChange,
  onReset,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  matchingCount,
  totalGamesCount,
  availableTeams,
  theme = 'dark'
}) => {
  const isDark = theme === 'dark';
  const [isExpanded, setIsExpanded] = useState<boolean>(() => {
  try {
    const saved = localStorage.getItem('baloncesto_filters_expanded');
    if (saved !== null) return saved === 'true';
  } catch (e) {}
  return true; // Si es la primera vez que entras, se abre por defecto
});
  useEffect(() => {
  try {
    localStorage.setItem('baloncesto_filters_expanded', String(isExpanded));
  } catch (e) {}
}, [isExpanded]); 
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  
  // 👇 NUEVO ESTADO PARA SABER QUÉ PRESET ESTÁ SELECCIONADO
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');

  // Track local string inputs and focus state to never block fluid decimal typing
  const [minOddsText, setMinOddsText] = useState<string>(filters.minOdds.toFixed(2));
  const [maxOddsText, setMaxOddsText] = useState<string>(filters.maxOdds.toFixed(2));
  const [isMinFocused, setIsMinFocused] = useState(false);
  const [isMaxFocused, setIsMaxFocused] = useState(false);

  useEffect(() => {
    if (!isMinFocused) {
      setMinOddsText(filters.minOdds.toFixed(2));
    }
  }, [filters.minOdds, isMinFocused]);

  useEffect(() => {
    if (!isMaxFocused) {
      setMaxOddsText(filters.maxOdds.toFixed(2));
    }
  }, [filters.maxOdds, isMaxFocused]);

  const isValueMode = filters.mode === 'VALUE';

  const handleModeSwitch = (newMode: 'VALUE' | 'HIGH_PROB') => {
    if (newMode === filters.mode) return;
    onChange({
      ...filters,
      mode: newMode,
      sortField: newMode === 'VALUE' ? 'edge' : 'modelProb',
      sortDirection: 'desc'
    });
  };

  const handleMinTextChange = (val: string) => {
    setMinOddsText(val);
    const cleaned = val.replace(',', '.').trim();
    const parsed = parseFloat(cleaned);
    if (!isNaN(parsed) && parsed >= 1.01 && parsed <= 30.0) {
      const nextMax = parsed > filters.maxOdds ? Number((parsed + 0.5).toFixed(2)) : filters.maxOdds;
      onChange({
        ...filters,
        minOdds: parsed,
        maxOdds: nextMax
      });
    }
  };

  const handleMinBlur = () => {
    setIsMinFocused(false);
    const cleaned = minOddsText.replace(',', '.').trim();
    let parsed = parseFloat(cleaned);
    if (isNaN(parsed) || parsed < 1.05) {
      parsed = 1.05;
    }
    setMinOddsText(parsed.toFixed(2));
    const nextMax = parsed > filters.maxOdds ? Number((parsed + 0.5).toFixed(2)) : filters.maxOdds;
    onChange({
      ...filters,
      minOdds: parsed,
      maxOdds: nextMax
    });
  };

  const handleMaxTextChange = (val: string) => {
    setMaxOddsText(val);
    const cleaned = val.replace(',', '.').trim();
    const parsed = parseFloat(cleaned);
    if (!isNaN(parsed) && parsed >= 1.01 && parsed <= 30.0) {
      const nextMin = parsed < filters.minOdds ? Math.max(1.05, Number((parsed - 0.5).toFixed(2))) : filters.minOdds;
      onChange({
        ...filters,
        minOdds: nextMin,
        maxOdds: parsed
      });
    }
  };

  const handleMaxBlur = () => {
    setIsMaxFocused(false);
    const cleaned = maxOddsText.replace(',', '.').trim();
    let parsed = parseFloat(cleaned);
    if (isNaN(parsed) || parsed < 1.10) {
      parsed = 5.00;
    }
    setMaxOddsText(parsed.toFixed(2));
    const nextMin = parsed < filters.minOdds ? Math.max(1.05, Number((parsed - 0.5).toFixed(2))) : filters.minOdds;
    onChange({
      ...filters,
      minOdds: nextMin,
      maxOdds: parsed
    });
  };

  const stepMinOdds = (delta: number) => {
    const next = Math.max(1.05, Number((filters.minOdds + delta).toFixed(2)));
    const nextMax = next > filters.maxOdds ? Number((next + 0.5).toFixed(2)) : filters.maxOdds;
    setMinOddsText(next.toFixed(2));
    onChange({ ...filters, minOdds: next, maxOdds: nextMax });
  };

  const stepMaxOdds = (delta: number) => {
    const next = Math.max(1.10, Number((filters.maxOdds + delta).toFixed(2)));
    const nextMin = next < filters.minOdds ? Math.max(1.05, Number((next - 0.5).toFixed(2))) : filters.minOdds;
    setMaxOddsText(next.toFixed(2));
    onChange({ ...filters, minOdds: nextMin, maxOdds: next });
  };

  const setOddsPreset = (min: number, max: number) => {
    setMinOddsText(min.toFixed(2));
    setMaxOddsText(max.toFixed(2));
    onChange({ ...filters, minOdds: min, maxOdds: max });
  };

  const toggleMarket = (market: MarketType) => {
    const exists = filters.selectedMarkets.includes(market);
    let next: MarketType[];
    if (exists) {
      next = filters.selectedMarkets.filter((m) => m !== market);
      if (next.length === 0) next = [market];
    } else {
      next = [...filters.selectedMarkets, market];
    }
    onChange({ ...filters, selectedMarkets: next });
  };

  const handleSavePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim()) return;
    onSavePreset(newPresetName.trim());
    setNewPresetName('');
    setShowPresetModal(false);
  };

  return (
    <div className={`rounded-xl border shadow-xl transition-colors ${
      isDark
        ? 'border-zinc-800 bg-zinc-900/90 text-white'
        : 'border-slate-200 bg-white text-slate-900 shadow-sm'
    }`}>
      {/* Top Bar: Mode Tabs & Actions */}
      <div className={`flex flex-wrap items-center justify-between border-b p-2.5 sm:p-3.5 gap-2 ${
        isDark ? 'border-zinc-800' : 'border-slate-200'
      }`}>
        {/* Dual Mode Switcher Tabs */}
        <div className={`flex items-center space-x-1 rounded-lg p-1 border ${
          isDark ? 'bg-zinc-950 border-zinc-800' : 'bg-slate-100 border-slate-200'
        }`}>
          <button
            onClick={() => handleModeSwitch('VALUE')}
            className={`flex items-center space-x-1.5 rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition ${
              isValueMode
                ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                : isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Flame className="h-3.5 w-3.5 fill-current" />
            <span>Puro Valor (+EV)</span>
          </button>
          <button
            onClick={() => handleModeSwitch('HIGH_PROB')}
            className={`flex items-center space-x-1.5 rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-semibold transition ${
              !isValueMode
                ? 'bg-cyan-500 text-zinc-950 shadow-md shadow-cyan-500/20'
                : isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Target className="h-3.5 w-3.5" />
            <span>Mayor Probabilidad</span>
          </button>
        </div>

        {/* Live Counter & Preset Controls */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Live Counter Badge */}
          <div className="flex items-center space-x-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-500">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>
              <strong className="font-bold">{matchingCount}</strong> apuestas
            </span>
          </div>

          {/* Preset Selector & Delete Button */}
          {presets.length > 0 && (
            <div className="flex items-center space-x-1">
              <select
                aria-label="Cargar configuración de filtro predefinida"
                value={selectedPresetId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedPresetId(val);
                  if (val) {
                    const found = presets.find((p) => p.id === val);
                    if (found) onLoadPreset(found);
                  }
                }}
                className={`rounded-lg border px-2 py-1 text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-800 text-zinc-300'
                    : 'border-slate-300 bg-slate-50 text-slate-800'
                }`}
              >
                <option value="" disabled>Presets...</option>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              {/* Botón de Eliminar (Solo aparece si hay un preset seleccionado) */}
              {selectedPresetId && (
                <button
                  onClick={() => {
                    onDeletePreset(selectedPresetId);
                    setSelectedPresetId('');
                  }}
                  className={`p-1 rounded-lg border transition ${
                    isDark
                      ? 'border-red-900/50 bg-red-950/30 text-red-400 hover:bg-red-900/50'
                      : 'border-red-200 bg-red-50 text-red-600 hover:bg-red-100'
                  }`}
                  title="Eliminar preset seleccionado"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Save Preset Button */}
          <button
            onClick={() => setShowPresetModal(true)}
            className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-xs transition ${
              isDark
                ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Guardar filtros actuales"
          >
            <Save className="h-3 w-3 text-emerald-500" />
            <span className="hidden sm:inline">Guardar</span>
          </button>

          {/* Reset Filters */}
          <button
            onClick={onReset}
            className={`flex items-center space-x-1 rounded-lg border px-2 py-1 text-xs transition ${
              isDark
                ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Restablecer filtros"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          {/* Toggle Accordion */}
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className={`rounded-lg p-1.5 ${
              isDark ? 'text-zinc-400 hover:bg-zinc-800' : 'text-slate-500 hover:bg-slate-100'
            }`}
            title={isExpanded ? 'Colapsar filtros' : 'Expandir filtros'}
          >
            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Expanded Filter Controls Body */}
      {isExpanded && (
        <div className="grid grid-cols-1 gap-2.5 sm:gap-3 p-3 sm:p-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Metric Slider (Edge / Prob) */}
          <div className={`rounded-lg border p-3 ${
            isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
          }`}>
            <div className="flex items-center justify-between text-xs mb-1">
              <label className="font-semibold">
                {isValueMode ? 'Edge Mínimo (%):' : 'Probabilidad Mínima (%):'}
              </label>
              <span className="font-mono font-bold text-emerald-500 text-sm">
                {isValueMode ? `+${filters.minEdge}%` : `${filters.minProb}%`}
              </span>
            </div>
            <input
              type="range"
              min={isValueMode ? 0 : 45}
              max={isValueMode ? 20 : 90}
              step={0.5}
              value={isValueMode ? filters.minEdge : filters.minProb}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (isValueMode) {
                  onChange({ ...filters, minEdge: val });
                } else {
                  onChange({ ...filters, minProb: val });
                }
              }}
              className="mt-2 w-full accent-emerald-500 h-2 rounded cursor-pointer"
            />
            <div className={`mt-2 flex justify-between text-[10px] font-mono ${
              isDark ? 'text-zinc-500' : 'text-slate-600 font-medium'
            }`}>
              <span>{isValueMode ? '0% (Cualquier valor)' : '45% (Equilibrado)'}</span>
              <span>{isValueMode ? '+15% (Ultra Alto)' : '85%+ (Certeza)'}</span>
            </div>
          </div>

          {/* 2. Rango de Cuotas (EDITABLE & STEPPERS & SLIDERS) */}
          <div className={`rounded-lg border p-3 ${
            isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
          }`}>
            <div className="flex items-center justify-between text-xs mb-1">
              <label className="font-semibold">Rango de Cuotas:</label>
              <span className="font-mono font-bold text-cyan-500 text-xs">
                {filters.minOdds.toFixed(2)} — {filters.maxOdds.toFixed(2)}
              </span>
            </div>

            {/* Steppers & Number Inputs */}
            <div className="grid grid-cols-2 gap-2 mt-1.5">
              {/* Min Odds */}
              <div>
                <span className={`text-[10px] block mb-0.5 font-semibold ${
                  isDark ? 'text-zinc-400' : 'text-slate-700'
                }`}>Mínima</span>
                <div className="flex items-center space-x-1">
                  <button
                    type="button"
                    onClick={() => stepMinOdds(-0.1)}
                    className={`h-7 w-6 rounded border flex items-center justify-center font-bold text-xs select-none active:scale-95 ${
                      isDark ? 'border-zinc-700 bg-zinc-800 text-white' : 'border-slate-300 bg-slate-200 text-slate-900'
                    }`}
                  >
                    -
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={minOddsText}
                    onFocus={() => setIsMinFocused(true)}
                    onChange={(e) => handleMinTextChange(e.target.value)}
                    onBlur={handleMinBlur}
                    className={`w-full rounded border py-1 px-1 font-mono text-center text-xs font-bold focus:outline-none focus:border-cyan-500 ${
                      isDark ? 'border-zinc-700 bg-zinc-800 text-white' : 'border-slate-300 bg-white text-slate-900'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => stepMinOdds(0.1)}
                    className={`h-7 w-6 rounded border flex items-center justify-center font-bold text-xs select-none active:scale-95 ${
                      isDark ? 'border-zinc-700 bg-zinc-800 text-white' : 'border-slate-300 bg-slate-200 text-slate-900'
                    }`}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Max Odds */}
              <div>
                <span className={`text-[10px] block mb-0.5 font-semibold ${
                  isDark ? 'text-zinc-400' : 'text-slate-700'
                }`}>Máxima</span>
                <div className="flex items-center space-x-1">
                  <button
                    type="button"
                    onClick={() => stepMaxOdds(-0.1)}
                    className={`h-7 w-6 rounded border flex items-center justify-center font-bold text-xs select-none active:scale-95 ${
                      isDark ? 'border-zinc-700 bg-zinc-800 text-white' : 'border-slate-300 bg-slate-200 text-slate-900'
                    }`}
                  >
                    -
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={maxOddsText}
                    onFocus={() => setIsMaxFocused(true)}
                    onChange={(e) => handleMaxTextChange(e.target.value)}
                    onBlur={handleMaxBlur}
                    className={`w-full rounded border py-1 px-1 font-mono text-center text-xs font-bold focus:outline-none focus:border-cyan-500 ${
                      isDark ? 'border-zinc-700 bg-zinc-800 text-white' : 'border-slate-300 bg-white text-slate-900'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => stepMaxOdds(0.1)}
                    className={`h-7 w-6 rounded border flex items-center justify-center font-bold text-xs select-none active:scale-95 ${
                      isDark ? 'border-zinc-700 bg-zinc-800 text-white' : 'border-slate-300 bg-slate-200 text-slate-900'
                    }`}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Range Slider for Instant Dragging */}
            <div className="mt-2 space-y-1">
              <input
                type="range"
                min={1.05}
                max={5.00}
                step={0.05}
                value={filters.minOdds}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  const nextMax = val > filters.maxOdds ? val + 0.5 : filters.maxOdds;
                  onChange({ ...filters, minOdds: val, maxOdds: nextMax });
                }}
                className="w-full accent-cyan-500 h-1.5 rounded cursor-pointer"
                title="Deslizar cuota mínima"
              />
            </div>

            {/* Quick Odds Presets */}
            <div className="mt-2 flex flex-wrap gap-1 text-[10px]">
              <button
                type="button"
                onClick={() => setOddsPreset(1.15, 1.85)}
                className={`rounded px-1.5 py-0.5 border ${
                  isDark ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800' : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                1.15-1.85
              </button>
              <button
                type="button"
                onClick={() => setOddsPreset(1.80, 2.60)}
                className={`rounded px-1.5 py-0.5 border ${
                  isDark ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800' : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                1.80-2.60
              </button>
              <button
                type="button"
                onClick={() => setOddsPreset(2.50, 8.00)}
                className={`rounded px-1.5 py-0.5 border ${
                  isDark ? 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800' : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                +2.50
              </button>
              <button
                type="button"
                onClick={() => setOddsPreset(1.05, 15.00)}
                className={`rounded px-1.5 py-0.5 border font-semibold ${
                  isDark ? 'border-zinc-800 bg-zinc-900 text-emerald-400 hover:bg-zinc-800' : 'border-slate-300 bg-slate-100 text-emerald-700 hover:bg-slate-200'
                }`}
              >
                Todas
              </button>
            </div>
          </div>

          {/* 3. Confianza & Bajas */}
          <div className={`rounded-lg border p-3 flex flex-col justify-between ${
            isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
          }`}>
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label className="font-semibold">Confianza Modelo:</label>
                <span className="font-mono font-bold text-purple-500">{filters.minConfidence}%</span>
              </div>
              <input
                type="range"
                min={40}
                max={90}
                step={1}
                value={filters.minConfidence}
                onChange={(e) => onChange({ ...filters, minConfidence: parseInt(e.target.value) })}
                className="mt-2 w-full accent-purple-500 h-2 rounded cursor-pointer"
              />
            </div>

            <div className={`mt-3 pt-2 border-t space-y-2 ${
              isDark ? 'border-zinc-800' : 'border-slate-200'
            }`}>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="injury-checkbox"
                  className="flex items-center space-x-2 text-xs cursor-pointer select-none"
                >
                  <input
                    id="injury-checkbox"
                    type="checkbox"
                    checked={filters.onlyInjuryGames}
                    onChange={(e) => onChange({ ...filters, onlyInjuryGames: e.target.checked })}
                    className="rounded border-zinc-700 text-emerald-500 focus:ring-0"
                  />
                  <span className="text-[11px] font-medium">Bajas Clave (Out/GTD)</span>
                </label>
                <AlertCircle className="h-3.5 w-3.5 text-amber-500" />
              </div>

              {/* IDEA 3 Filter: Solo Dinero Inteligente (Sharp Action) */}
              <div className="flex items-center justify-between">
                <label
                  htmlFor="sharp-checkbox"
                  className="flex items-center space-x-2 text-xs cursor-pointer select-none"
                >
                  <input
                    id="sharp-checkbox"
                    type="checkbox"
                    checked={!!filters.onlySharpMoney}
                    onChange={(e) => onChange({ ...filters, onlySharpMoney: e.target.checked })}
                    className="rounded border-zinc-700 text-cyan-500 focus:ring-0"
                  />
                  <span className="text-[11px] font-medium text-cyan-400">🐋 Dinero Inteligente (Sharp)</span>
                </label>
              </div>

              {/* IDEA 2 Filter: Casa de Apuestas Preferida (Line Shopping) */}
              <div className="pt-1">
                <label className="text-[10px] text-zinc-500 block mb-0.5 font-semibold">Comparador Multicasa:</label>
                <select
                  value={filters.preferredBookmaker || 'ALL'}
                  onChange={(e) => onChange({ ...filters, preferredBookmaker: e.target.value as any })}
                  className={`w-full text-[11px] py-1 px-2 rounded border font-mono ${
                    isDark ? 'bg-zinc-900 border-zinc-700 text-zinc-200' : 'bg-white border-slate-300 text-slate-800'
                  }`}
                >
                  <option value="ALL">Todas las Casas (Mejor Cuota Automática)</option>
                  <option value="Pinnacle">Pinnacle (Bajo Margen)</option>
                  <option value="Bet365">Bet365</option>
                  <option value="DraftKings">DraftKings</option>
                  <option value="FanDuel">FanDuel</option>
                </select>
              </div>
            </div>
          </div>

          {/* 4. Rango de Fechas & Buscador */}
          <div className={`rounded-lg border p-3 flex flex-col justify-between ${
            isDark ? 'border-zinc-800 bg-zinc-950/60' : 'border-slate-200 bg-slate-50'
          }`}>
            <div>
              <label className="text-xs font-semibold block mb-1">Rango de Fechas:</label>
              <div className="grid grid-cols-4 gap-1 text-[11px] font-medium">
                {(['all', 'today', 'tomorrow', 'week'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onChange({ ...filters, dateFilter: r })}
                    className={`rounded py-1 text-center capitalize transition ${
                      filters.dateFilter === r
                        ? 'bg-emerald-500 text-zinc-950 font-bold shadow-sm'
                        : isDark ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700' : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                    }`}
                  >
                    {r === 'all' ? 'Todos' : r === 'today' ? 'Hoy' : r === 'tomorrow' ? 'Mañana' : 'Semana'}
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Search */}
            <div className="relative mt-2">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                placeholder="Buscar equipo o jugador..."
                value={filters.searchQuery}
                onChange={(e) => onChange({ ...filters, searchQuery: e.target.value })}
                className={`w-full rounded border py-1 pl-8 pr-2 text-xs focus:outline-none focus:border-emerald-500 ${
                  isDark
                    ? 'border-zinc-700 bg-zinc-800 text-white placeholder-zinc-500'
                    : 'border-slate-300 bg-white text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          </div>

          {/* 5. Mercados a Incluir */}
          <div className={`col-span-1 sm:col-span-2 lg:col-span-4 rounded-lg border p-3 ${
            isDark ? 'border-zinc-800 bg-zinc-950/40' : 'border-slate-200 bg-slate-50'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold">
                Mercados Incluidos ({filters.selectedMarkets.length}/{MARKET_LABELS.length}):
              </span>
              <div className="space-x-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => onChange({ ...filters, selectedMarkets: MARKET_LABELS.map((m) => m.type) })}
                  className="text-emerald-500 hover:underline font-bold"
                >
                  Todos
                </button>
                <span className={isDark ? 'text-zinc-500' : 'text-slate-400'}>|</span>
                <button
                  type="button"
                  onClick={() => onChange({ ...filters, selectedMarkets: ['MONEYLINE', 'SPREAD', 'TOTAL'] })}
                  className={`hover:underline font-medium ${
                    isDark ? 'text-zinc-400 hover:text-zinc-200' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Principales
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {MARKET_LABELS.map((m) => {
                const isSelected = filters.selectedMarkets.includes(m.type);
                return (
                  <button
                    key={m.type}
                    type="button"
                    onClick={() => toggleMarket(m.type)}
                    className={`flex items-center space-x-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                      isSelected
                        ? isDark
                          ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300 font-semibold'
                          : 'border-emerald-500 bg-emerald-50 text-emerald-800 font-bold'
                        : isDark
                          ? 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {isSelected ? (
                      <CheckSquare className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Square className={`h-3.5 w-3.5 ${isDark ? 'text-zinc-400' : 'text-slate-400'}`} />
                    )}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Preset Modal */}
      {showPresetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in duration-150">
          <div className={`w-full max-w-sm rounded-xl border p-5 shadow-2xl ${
            isDark ? 'border-zinc-700 bg-zinc-900 text-white' : 'border-slate-300 bg-white text-slate-900'
          }`}>
            <h3 className="text-base font-bold">Guardar Preset de Filtros</h3>
            <p className={`mt-1 text-xs ${isDark ? 'text-zinc-400' : 'text-slate-600'}`}>
              Guarda tus criterios actuales para cargarlos rápidamente.
            </p>
            <form onSubmit={handleSavePresetSubmit} className="mt-4">
              <input
                type="text"
                autoFocus
                placeholder="Nombre del preset..."
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:border-emerald-500 ${
                  isDark ? 'border-zinc-700 bg-zinc-800 text-white' : 'border-slate-300 bg-slate-50 text-slate-900'
                }`}
              />
              <div className="mt-4 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowPresetModal(false)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    isDark ? 'text-zinc-400 hover:bg-zinc-800' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
