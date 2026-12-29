import type {
  ContextSnapshot,
  DashboardElementConfig,
  DashboardWidgetState,
} from '../types/flow';
import {
  ROW_HEIGHT_CLASS,
  resolveBoundValue,
  type ResolvedDashboardItem,
} from '../utils/dashboardLayout';
import {
  parseDashboardColumns,
  parseDashboardFormFields,
  parseDashboardOptions,
} from '../utils/dashboardParsers';
import {
  ChartCard,
  GaugeCard,
  InputElementCard,
  MediaCard,
  TemplateCard,
  formatDisplayNumber,
} from './DashboardView';
import {
  ButtonGroupWidgetCard,
  ColorPickerWidgetCard,
  DatePickerWidgetCard,
  DropdownWidgetCard,
  FormWidgetCard,
  NotificationWidgetCard,
  NumericWidgetCard,
  SliderWidgetCard,
  TableWidgetCard,
  TextInputWidgetCard,
} from './DashboardWidgetsExtra';
import {
  AreaTrendCard,
  DonutDistributionCard,
  EventsTimelineCard,
  KpiStatCard,
  PostureRingCard,
  RankedBarListCard,
  RecentAlertsFeedCard,
  WorldHotspotMapCard,
  type AlertFeedItem,
  type DonutSlice,
  type MapHotspot,
  type RankedBarItem,
  type TimelineEventItem,
  type TrendPoint,
} from './OperationsWidgets';

const noop = () => {};

interface DashboardItemPreviewProps {
  item: ResolvedDashboardItem;
  groupTitle: string;
  context: ContextSnapshot;
  widgets: DashboardWidgetState[];
  showTimestamps?: boolean;
}

/**
 * Renders the REAL live Dashboard card appearance (read-only preview) inside
 * the WYSIWYG Dashboard Editor so users see exact gauges, charts, buttons,
 * switches, sliders, tables, and colors while dragging and resizing.
 */
export function DashboardItemPreview({
  item,
  groupTitle,
  context,
  widgets,
  showTimestamps,
}: DashboardItemPreviewProps) {
  if (item.kind === 'widget') {
    const { widget: w, cfg } = item;
    const title = cfg.title?.trim() || w.label;
    const rowHeightClass = ROW_HEIGHT_CLASS[cfg.rowHeight || 'normal'];

    if (w.type === 'ui_gauge') {
      return <GaugeCard widget={w} cfg={cfg} />;
    }
    if (w.type === 'ui_chart') {
      return <ChartCard widget={w} cfg={cfg} />;
    }
    if (w.type === 'ui_text') {
      return (
        <div
          className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between h-full ${rowHeightClass}`}
        >
          <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
          <p
            className="text-sm font-medium text-[var(--wf-text)] mt-3 break-words"
            style={cfg.accentColor ? { color: cfg.accentColor } : undefined}
          >
            {w.value === null || w.value === undefined
              ? '—'
              : typeof w.value === 'object'
              ? JSON.stringify(w.value)
              : String(w.value)}
          </p>
          {showTimestamps && w.updatedAt && (
            <span className="text-[10.5px] font-mono text-[var(--wf-text-subtle)] mt-2 tabular-nums">
              Updated {new Date(w.updatedAt).toLocaleTimeString()}
            </span>
          )}
        </div>
      );
    }
    if (w.type === 'ui_button') {
      return (
        <div
          className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
        >
          <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">{title}</span>
          <div
            className="h-10 px-4 rounded-md text-xs font-semibold text-white bg-[var(--wf-accent)] flex items-center justify-center"
            style={cfg.accentColor ? { backgroundColor: cfg.accentColor } : undefined}
          >
            {cfg.buttonLabel || title}
          </div>
        </div>
      );
    }
    if (w.type === 'ui_template') {
      return (
        <TemplateCard
          id={w.nodeId}
          title={title}
          html={w.html || ''}
          value={w.value}
          height={w.height}
          badge={w.templateLanguage === 'csharp' ? 'C#' : 'HTML'}
          error={w.error}
          accentColor={cfg.accentColor}
        />
      );
    }
    if (w.type === 'ui_media') {
      return (
        <MediaCard
          title={title}
          url={w.mediaUrl}
          mediaType={w.mediaType}
          fit={w.fit}
          height={w.height}
          controls={w.controls}
          autoplay={false}
          loop={false}
          muted={true}
          caption={w.caption}
          error={w.error}
          accentColor={cfg.accentColor}
        />
      );
    }
    if (w.type === 'ui_table') {
      return (
        <TableWidgetCard
          title={title}
          data={w.value}
          columns={w.columns}
          pageSize={w.pageSize}
          searchable={w.searchable}
          showExport={w.showExport}
          height={w.height}
          accentColor={cfg.accentColor}
          rowHeightClass={rowHeightClass}
          onRowClick={noop}
        />
      );
    }
    if (w.type === 'ui_form') {
      return (
        <FormWidgetCard
          title={title}
          fields={w.formFields || []}
          value={w.value}
          submitLabel={w.submitLabel}
          cancelLabel={w.cancelLabel}
          accentColor={cfg.accentColor}
          rowHeightClass={rowHeightClass}
          onSubmit={noop}
        />
      );
    }
    if (w.type === 'ui_dropdown') {
      return (
        <DropdownWidgetCard
          title={title}
          options={w.options || []}
          value={w.value}
          placeholder={w.placeholder}
          accentColor={cfg.accentColor}
          rowHeightClass={rowHeightClass}
          onChange={noop}
        />
      );
    }
    if (w.type === 'ui_numeric') {
      return (
        <NumericWidgetCard
          title={title}
          value={w.value}
          min={w.min}
          max={w.max}
          step={w.step}
          unit={w.unit}
          accentColor={cfg.accentColor}
          rowHeightClass={rowHeightClass}
          onChange={noop}
        />
      );
    }
    if (w.type === 'ui_slider') {
      return (
        <SliderWidgetCard
          title={title}
          value={w.value}
          min={w.min}
          max={w.max}
          step={w.step}
          unit={w.unit}
          accentColor={cfg.accentColor}
          rowHeightClass={rowHeightClass}
          onChange={noop}
        />
      );
    }
    if (w.type === 'ui_text_input') {
      return (
        <TextInputWidgetCard
          title={title}
          value={w.value}
          inputType={w.inputType}
          placeholder={w.placeholder}
          accentColor={cfg.accentColor}
          rowHeightClass={rowHeightClass}
          onSubmit={noop}
        />
      );
    }
    if (w.type === 'ui_date_picker') {
      return (
        <DatePickerWidgetCard
          title={title}
          value={w.value}
          rowHeightClass={rowHeightClass}
          onChange={noop}
        />
      );
    }
    if (w.type === 'ui_colour_picker') {
      return (
        <ColorPickerWidgetCard
          title={title}
          value={w.value}
          rowHeightClass={rowHeightClass}
          onChange={noop}
        />
      );
    }
    if (w.type === 'ui_button_group') {
      return (
        <ButtonGroupWidgetCard
          title={title}
          options={w.options || []}
          value={w.value}
          accentColor={cfg.accentColor}
          rowHeightClass={rowHeightClass}
          onChange={noop}
        />
      );
    }
    if (w.type === 'ui_toast') {
      return (
        <NotificationWidgetCard
          title={title}
          message={w.value}
          caption={w.caption}
          severity={w.severity}
          updatedAt={w.updatedAt}
          rowHeightClass={rowHeightClass}
        />
      );
    }
    if (w.type === 'ui_kpi') {
      return (
        <KpiStatCard
          title={title}
          value={w.value === null || w.value === undefined ? '—' : String(w.value)}
          unit={w.unit}
          trend={w.trend}
          trendDir={w.trendDir}
          subtitle={w.subtitle}
          accentColor={cfg.accentColor || w.color || '#3b82f6'}
        />
      );
    }
    if (w.type === 'ui_donut') {
      return (
        <DonutDistributionCard
          title={title}
          slices={Array.isArray(w.value) ? (w.value as DonutSlice[]) : []}
          centerCaption={w.subtitle || 'Total'}
        />
      );
    }
    if (w.type === 'ui_ring') {
      return (
        <PostureRingCard
          title={title}
          score={Number(w.value) || 0}
          statusLabel={w.statusLabel}
          description={w.subtitle}
          buttonLabel={w.buttonLabel}
          accentColor={cfg.accentColor || w.color}
        />
      );
    }
    if (w.type === 'ui_ranked_bars') {
      return (
        <RankedBarListCard
          title={title}
          items={Array.isArray(w.value) ? (w.value as RankedBarItem[]) : []}
        />
      );
    }
    if (w.type === 'ui_alerts') {
      return (
        <RecentAlertsFeedCard
          title={title}
          items={Array.isArray(w.value) ? (w.value as AlertFeedItem[]) : []}
        />
      );
    }
    if (w.type === 'ui_timeline') {
      return (
        <EventsTimelineCard
          title={title}
          events={Array.isArray(w.value) ? (w.value as TimelineEventItem[]) : []}
        />
      );
    }
    if (w.type === 'ui_map') {
      return (
        <WorldHotspotMapCard
          title={title}
          hotspots={Array.isArray(w.value) ? (w.value as MapHotspot[]) : []}
        />
      );
    }
    // ui_switch
    const checked = Boolean(w.value);
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex items-center justify-between gap-4 h-full ${rowHeightClass}`}
      >
        <div>
          <div className="text-xs font-medium text-[var(--wf-text-muted)]">{title}</div>
          <div className="text-xs font-mono text-[var(--wf-text-subtle)] mt-1">
            {checked ? cfg.onLabel || 'On' : cfg.offLabel || 'Off'}
          </div>
        </div>
        <div
          className={`w-12 h-7 rounded-full p-0.5 ${
            checked ? 'bg-[#0d9488]' : 'bg-[var(--wf-border-strong)]'
          }`}
          style={checked && cfg.accentColor ? { backgroundColor: cfg.accentColor } : undefined}
        >
          <span
            className={`block w-6 h-6 rounded-full bg-white shadow-xs ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </div>
      </div>
    );
  }

  // Custom Dashboard element preview
  const el: DashboardElementConfig = item.element;
  const rowHeightClass = ROW_HEIGHT_CLASS[el.rowHeight || 'normal'];
  const bound = resolveBoundValue(el, context, widgets);
  const unit = el.props?.unit ?? bound.unit ?? '';
  const decimals = el.props?.decimals ?? 1;

  if (el.type === 'heading') {
    return (
      <h3
        className="text-base font-semibold text-[var(--wf-text)] pt-2 pb-1 border-b border-[var(--wf-border)]"
        style={el.accentColor ? { color: el.accentColor } : undefined}
      >
        {el.title || 'Section'}
      </h3>
    );
  }
  if (el.type === 'divider') {
    return (
      <div className="flex items-center py-5">
        <div
          className="w-full border-t border-[var(--wf-border-strong)]"
          style={el.accentColor ? { borderColor: el.accentColor } : undefined}
        />
      </div>
    );
  }
  if (el.type === 'note') {
    return (
      <div
        className={`p-4 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface-subtle)] h-full ${rowHeightClass}`}
      >
        {el.title && (
          <div className="text-xs font-semibold text-[var(--wf-text)] mb-1.5">{el.title}</div>
        )}
        <p className="text-xs text-[var(--wf-text-muted)] whitespace-pre-wrap leading-relaxed">
          {el.props?.content || 'Add note text in the Inspector.'}
        </p>
      </div>
    );
  }
  if (el.type === 'image') {
    return (
      <MediaCard
        title={el.title || 'Image'}
        url={el.props?.imageUrl?.trim()}
        mediaType="auto"
        fit={el.props?.fit || 'contain'}
        height={el.props?.height || 220}
        caption={el.props?.caption}
        accentColor={el.accentColor}
      />
    );
  }
  if (el.type === 'media') {
    const boundUrl =
      el.binding?.source && el.binding.source !== 'none' && typeof bound.value === 'string'
        ? bound.value
        : undefined;
    return (
      <MediaCard
        title={el.title || 'Media'}
        url={(boundUrl || el.props?.mediaUrl || '').trim()}
        mediaType={el.props?.mediaType || 'auto'}
        fit={el.props?.fit || 'contain'}
        height={el.props?.height || 220}
        controls={el.props?.controls !== false}
        autoplay={false}
        loop={false}
        muted={true}
        caption={el.props?.caption}
        accentColor={el.accentColor}
      />
    );
  }
  if (el.type === 'gauge') {
    return (
      <GaugeCard
        widget={{
          nodeId: el.id,
          type: 'ui_gauge',
          label: el.title || 'Gauge',
          group: groupTitle,
          tabId: '',
          unit,
          min: el.props?.min ?? 0,
          max: el.props?.max ?? 100,
          value: bound.value ?? 62,
        }}
        cfg={{ nodeId: el.id, title: el.title, rowHeight: el.rowHeight, accentColor: el.accentColor, order: el.order }}
      />
    );
  }
  if (el.type === 'chart') {
    if (el.accentColor === '#7c5cff' || (el.rowHeight === 'tall' && (el.colSpan || 1) === 1)) {
      const trendPoints: TrendPoint[] =
        bound.history && bound.history.length >= 2
          ? bound.history.slice(-10).map((pt) => ({
              label: new Date(pt.t).toLocaleTimeString([], { minute: '2-digit', second: '2-digit' }),
              value: Number(pt.v.toFixed(1)),
            }))
          : [
              { label: 'Mon', value: 24 },
              { label: 'Tue', value: 30 },
              { label: 'Wed', value: 36 },
              { label: 'Thu', value: 44 },
              { label: 'Fri', value: 41 },
              { label: 'Sat', value: 33 },
              { label: 'Sun', value: 28 },
            ];
      return (
        <AreaTrendCard
          title={el.title || 'Activity Over Time'}
          points={trendPoints}
          unit={unit}
          accentColor={el.accentColor || '#7c5cff'}
        />
      );
    }
    const sampleHistory =
      bound.history && bound.history.length > 0
        ? bound.history
        : [
            { t: 1, v: 22 },
            { t: 2, v: 25 },
            { t: 3, v: 24 },
            { t: 4, v: 28 },
            { t: 5, v: 27 },
            { t: 6, v: 31 },
          ];
    return (
      <ChartCard
        widget={{
          nodeId: el.id,
          type: 'ui_chart',
          label: el.title || 'Chart',
          group: groupTitle,
          tabId: '',
          unit,
          value: bound.value,
          history: sampleHistory,
        }}
        cfg={{ nodeId: el.id, title: el.title, rowHeight: el.rowHeight, accentColor: el.accentColor, order: el.order }}
      />
    );
  }
  if (el.type === 'metric') {
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between h-full ${rowHeightClass}`}
      >
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
          {el.title || 'Metric'}
        </span>
        <div
          className="text-2xl font-mono font-semibold text-[var(--wf-text)] tabular-nums mt-2"
          style={el.accentColor ? { color: el.accentColor } : undefined}
        >
          {formatDisplayNumber(bound.value, decimals, unit)}
        </div>
        {el.binding?.key && el.binding.source !== 'none' && (
          <span className="text-[10.5px] font-mono text-[var(--wf-text-subtle)] mt-1 truncate">
            {el.binding.source}.{el.binding.key}
          </span>
        )}
      </div>
    );
  }
  if (el.type === 'progress') {
    const min = el.props?.min ?? 0;
    const max = el.props?.max ?? 100;
    const num = Number(bound.value);
    const valid = bound.value !== undefined && bound.value !== null && !Number.isNaN(num);
    const pct = valid ? Math.max(0, Math.min(100, ((num - min) / (max - min || 1)) * 100)) : 58;
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
            {el.title || 'Progress'}
          </span>
          <span className="text-xs font-mono font-semibold text-[var(--wf-text)] tabular-nums">
            {valid ? `${num.toFixed(Math.max(0, decimals))}${unit}` : '—'}
          </span>
        </div>
        <div className="w-full h-3 rounded-full bg-[var(--wf-border)] overflow-hidden">
          <div
            className="h-full rounded-full"
            style={{ width: `${pct}%`, backgroundColor: el.accentColor || '#0d9488' }}
          />
        </div>
        <div className="flex justify-between text-[10px] font-mono text-[var(--wf-text-subtle)]">
          <span>{min}{unit}</span>
          <span>{Math.round(pct)}%</span>
          <span>{max}{unit}</span>
        </div>
      </div>
    );
  }
  if (el.type === 'led') {
    const isOn =
      bound.value === true ||
      bound.value === 1 ||
      bound.value === '1' ||
      String(bound.value).toLowerCase() === 'true' ||
      String(bound.value).toLowerCase() === 'on';
    const onColor = el.accentColor || '#1de982';
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex items-center justify-between gap-4 h-full ${rowHeightClass}`}
      >
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
            {el.title || 'Status'}
          </div>
          <div className="text-xs font-mono font-semibold text-[var(--wf-text)] mt-1">
            {isOn ? el.props?.onLabel || 'ON' : el.props?.offLabel || 'OFF'}
          </div>
        </div>
        <span
          className="w-5 h-5 rounded-full border border-white/20 shrink-0"
          style={{ backgroundColor: isOn ? onColor : 'var(--wf-border-strong)' }}
        />
      </div>
    );
  }
  if (el.type === 'text') {
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between h-full ${rowHeightClass}`}
      >
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
          {el.title || 'Text'}
        </span>
        <p
          className="text-sm font-medium text-[var(--wf-text)] mt-2 break-words"
          style={el.accentColor ? { color: el.accentColor } : undefined}
        >
          {bound.value === null || bound.value === undefined
            ? '—'
            : typeof bound.value === 'object'
            ? JSON.stringify(bound.value)
            : String(bound.value)}
        </p>
      </div>
    );
  }
  if (el.type === 'button') {
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
      >
        <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
          {el.title || 'Action'}
        </span>
        <div
          className="h-10 px-4 rounded-md text-xs font-semibold text-white bg-[var(--wf-accent)] flex items-center justify-center"
          style={el.accentColor ? { backgroundColor: el.accentColor } : undefined}
        >
          {el.props?.buttonLabel || el.title || 'Trigger'}
        </div>
      </div>
    );
  }
  if (el.type === 'switch') {
    const checked =
      bound.value === true ||
      bound.value === 1 ||
      bound.value === '1' ||
      String(bound.value).toLowerCase() === 'true';
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex items-center justify-between gap-4 h-full ${rowHeightClass}`}
      >
        <div className="min-w-0">
          <div className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
            {el.title || 'Switch'}
          </div>
          <div className="text-xs font-mono text-[var(--wf-text-subtle)] mt-1">
            {checked ? el.props?.onLabel || 'On' : el.props?.offLabel || 'Off'}
          </div>
        </div>
        <div
          className={`w-12 h-7 rounded-full p-0.5 ${
            checked ? 'bg-[#0d9488]' : 'bg-[var(--wf-border-strong)]'
          }`}
          style={checked && el.accentColor ? { backgroundColor: el.accentColor } : undefined}
        >
          <span
            className={`block w-6 h-6 rounded-full bg-white shadow-xs ${
              checked ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </div>
      </div>
    );
  }
  if (el.type === 'slider') {
    const min = el.props?.min ?? 0;
    const max = el.props?.max ?? 100;
    const num = Number(bound.value);
    const val = !Number.isNaN(num) && bound.value !== undefined ? num : Math.round((min + max) / 2);
    return (
      <div
        className={`p-5 rounded-lg border border-[var(--wf-border)] bg-[var(--wf-surface)] flex flex-col justify-between gap-3 h-full ${rowHeightClass}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--wf-text-muted)] truncate">
            {el.title || 'Slider'}
          </span>
          <span className="text-xs font-mono font-semibold text-[var(--wf-text)] tabular-nums">
            {val.toFixed(Math.max(0, decimals))}{unit}
          </span>
        </div>
        <input
          type="range"
          min={min}
          max={max}
          value={Math.max(min, Math.min(max, val))}
          readOnly
          className="w-full"
          style={{ accentColor: el.accentColor || '#0d9488' }}
        />
        <div className="flex justify-between text-[10px] font-mono text-[var(--wf-text-subtle)]">
          <span>{min}{unit}</span>
          <span>{max}{unit}</span>
        </div>
      </div>
    );
  }
  if (el.type === 'template') {
    return (
      <TemplateCard
        id={el.id}
        title={el.title || 'HTML Template'}
        html={el.props?.templateCode || ''}
        value={bound.value}
        height={el.props?.height}
        badge="HTML"
        accentColor={el.accentColor}
      />
    );
  }
  if (el.type === 'table') {
    let tableData: unknown = bound.value;
    if ((tableData === undefined || tableData === null) && el.props?.sampleDataText) {
      try {
        tableData = JSON.parse(el.props.sampleDataText);
      } catch {
        tableData = [];
      }
    }
    return (
      <TableWidgetCard
        title={el.title || 'Data Table'}
        data={tableData}
        columns={parseDashboardColumns(el.props?.columnsText)}
        pageSize={el.props?.pageSize || 10}
        searchable={el.props?.searchable !== false}
        showExport={el.props?.showExport !== false}
        height={el.props?.height || 240}
        accentColor={el.accentColor}
        rowHeightClass={rowHeightClass}
        onRowClick={noop}
      />
    );
  }
  if (el.type === 'form') {
    return (
      <FormWidgetCard
        title={el.title || 'Form'}
        fields={parseDashboardFormFields(el.props?.formFieldsText)}
        value={bound.value}
        submitLabel={el.props?.submitLabel || 'Submit'}
        cancelLabel={el.props?.cancelLabel || 'Reset'}
        accentColor={el.accentColor}
        rowHeightClass={rowHeightClass}
        onSubmit={noop}
      />
    );
  }
  if (el.type === 'dropdown') {
    return (
      <DropdownWidgetCard
        title={el.title || 'Dropdown'}
        options={parseDashboardOptions(el.props?.optionsText)}
        value={bound.value}
        placeholder={el.props?.placeholder || 'Choose option...'}
        accentColor={el.accentColor}
        rowHeightClass={rowHeightClass}
        onChange={noop}
      />
    );
  }
  if (el.type === 'numeric') {
    return (
      <NumericWidgetCard
        title={el.title || 'Numeric'}
        value={bound.value}
        min={el.props?.min ?? 0}
        max={el.props?.max ?? 100}
        step={el.props?.step ?? 1}
        unit={unit}
        accentColor={el.accentColor}
        rowHeightClass={rowHeightClass}
        onChange={noop}
      />
    );
  }
  if (el.type === 'buttongroup') {
    return (
      <ButtonGroupWidgetCard
        title={el.title || 'Button Group'}
        options={parseDashboardOptions(el.props?.optionsText)}
        value={bound.value}
        accentColor={el.accentColor}
        rowHeightClass={rowHeightClass}
        onChange={noop}
      />
    );
  }
  if (el.type === 'date') {
    return (
      <DatePickerWidgetCard
        title={el.title || 'Date'}
        value={bound.value}
        rowHeightClass={rowHeightClass}
        onChange={noop}
      />
    );
  }
  if (el.type === 'color') {
    return (
      <ColorPickerWidgetCard
        title={el.title || 'Colour'}
        value={bound.value}
        rowHeightClass={rowHeightClass}
        onChange={noop}
      />
    );
  }
  if (el.type === 'notification') {
    return (
      <NotificationWidgetCard
        title={el.title || 'Notification'}
        message={bound.value ?? el.props?.content ?? ''}
        severity={el.props?.severity || 'info'}
        rowHeightClass={rowHeightClass}
      />
    );
  }
  const parseJsonList = <T,>(raw: unknown, fallbackText?: string): T[] => {
    if (Array.isArray(raw)) return raw as T[];
    if (typeof raw === 'string' && raw.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as T[];
      } catch {
        // fallback below
      }
    }
    if (fallbackText) {
      try {
        const parsed = JSON.parse(fallbackText);
        if (Array.isArray(parsed)) return parsed as T[];
      } catch {
        return [];
      }
    }
    return [];
  };
  if (el.type === 'kpi') {
    const val = bound.value ?? el.props?.staticValue ?? '—';
    const num = Number(val);
    const display =
      val === '—' || val === null || val === undefined || val === ''
        ? '—'
        : !Number.isNaN(num) && Number.isFinite(num) && el.props?.decimals !== undefined
        ? num.toFixed(Math.max(0, el.props.decimals))
        : String(val);
    return (
      <KpiStatCard
        title={el.title || 'KPI'}
        value={display}
        unit={unit}
        trend={el.props?.trend}
        trendDir={el.props?.trendDir || 'up'}
        subtitle={el.props?.subtitle}
        accentColor={el.accentColor || '#3b82f6'}
      />
    );
  }
  if (el.type === 'donut') {
    return (
      <DonutDistributionCard
        title={el.title || 'Donut Chart'}
        slices={parseJsonList<DonutSlice>(bound.value, el.props?.sampleDataText)}
        centerCaption={el.props?.subtitle || 'Total'}
      />
    );
  }
  if (el.type === 'map') {
    return (
      <WorldHotspotMapCard
        title={el.title || 'World Event Map'}
        hotspots={parseJsonList<MapHotspot>(bound.value, el.props?.sampleDataText)}
      />
    );
  }
  if (el.type === 'alerts') {
    return (
      <RecentAlertsFeedCard
        title={el.title || 'Recent Alerts'}
        items={parseJsonList<AlertFeedItem>(bound.value, el.props?.sampleDataText)}
      />
    );
  }
  if (el.type === 'ranked_bars') {
    return (
      <RankedBarListCard
        title={el.title || 'Ranked Bars'}
        items={parseJsonList<RankedBarItem>(bound.value, el.props?.sampleDataText)}
      />
    );
  }
  if (el.type === 'posture_ring') {
    return (
      <PostureRingCard
        title={el.title || 'System Posture'}
        score={Number(bound.value ?? el.props?.staticValue ?? 86) || 0}
        statusLabel={el.props?.statusLabel}
        description={el.props?.subtitle}
        buttonLabel={el.props?.buttonLabel || 'View Details'}
        accentColor={el.accentColor}
      />
    );
  }
  if (el.type === 'timeline') {
    return (
      <EventsTimelineCard
        title={el.title || 'Events Timeline'}
        events={parseJsonList<TimelineEventItem>(bound.value, el.props?.sampleDataText)}
      />
    );
  }
  return (
    <InputElementCard
      element={el}
      value={bound.value}
      rowHeightClass={rowHeightClass}
      onSubmit={noop}
    />
  );
}
