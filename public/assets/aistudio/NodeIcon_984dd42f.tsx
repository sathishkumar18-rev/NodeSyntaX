import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  Bell,
  Binary,
  Bot,
  Box,
  Boxes,
  Braces,
  Bug,
  Cable,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudDownload,
  Code,
  Code2,
  CornerDownRight,
  CornerUpLeft,
  CornerUpRight,
  Cpu,
  Database,
  Dot,
  FileCode,
  FileInput,
  FilePlus,
  FileSpreadsheet,
  FileText,
  Film,
  Filter,
  Gauge,
  Globe,
  Group,
  Hash,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LineChart,
  Mail,
  MailOpen,
  Network,
  Package,
  Palette,
  PhoneForwarded,
  Plug,
  PlugZap,
  Radio,
  ScanText,
  Search,
  Send,
  Server,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Split,
  SquareMousePointer,
  Table,
  Tags,
  Terminal,
  Timer,
  ToggleRight,
  Type,
  Ungroup,
  Webhook,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';

interface NodeIconProps {
  name: string;
  className?: string;
}

export function NodeIcon({ name, className = 'w-4 h-4' }: NodeIconProps) {
  switch (name) {
    case 'zap': return <Zap className={className} />;
    case 'bug': return <Bug className={className} />;
    case 'check-circle': return <CheckCircle2 className={className} />;
    case 'alert-triangle': return <AlertTriangle className={className} />;
    case 'activity': return <Activity className={className} />;
    case 'corner-down-right': return <CornerDownRight className={className} />;
    case 'corner-up-right': return <CornerUpRight className={className} />;
    case 'phone-forwarded': return <PhoneForwarded className={className} />;
    case 'file-text': return <FileText className={className} />;
    case 'dot': return <Dot className={className} />;
    case 'code-2': return <Code2 className={className} />;
    case 'code': return <Code className={className} />;
    case 'terminal': return <Terminal className={className} />;
    case 'split': return <Split className={className} />;
    case 'arrow-left-right': return <ArrowLeftRight className={className} />;
    case 'sliders-horizontal': return <SlidersHorizontal className={className} />;
    case 'file-code': return <FileCode className={className} />;
    case 'clock': return <Clock className={className} />;
    case 'timer': return <Timer className={className} />;
    case 'filter': return <Filter className={className} />;
    case 'globe': return <Globe className={className} />;
    case 'send': return <Send className={className} />;
    case 'cloud-download': return <CloudDownload className={className} />;
    case 'radio': return <Radio className={className} />;
    case 'wifi': return <Wifi className={className} />;
    case 'cable': return <Cable className={className} />;
    case 'plug-zap': return <PlugZap className={className} />;
    case 'cpu': return <Cpu className={className} />;
    case 'network': return <Network className={className} />;
    case 'server': return <Server className={className} />;
    case 'database': return <Database className={className} />;
    case 'mail': return <Mail className={className} />;
    case 'mail-open': return <MailOpen className={className} />;
    case 'ungroup': return <Ungroup className={className} />;
    case 'group': return <Group className={className} />;
    case 'arrow-up-down': return <ArrowUpDown className={className} />;
    case 'layers': return <Layers className={className} />;
    case 'braces': return <Braces className={className} />;
    case 'table': return <Table className={className} />;
    case 'file-plus': return <FilePlus className={className} />;
    case 'file-input': return <FileInput className={className} />;
    case 'file-spreadsheet': return <FileSpreadsheet className={className} />;
    case 'gauge': return <Gauge className={className} />;
    case 'line-chart': return <LineChart className={className} />;
    case 'image': return <ImageIcon className={className} />;
    case 'film': return <Film className={className} />;
    case 'type': return <Type className={className} />;
    case 'square-mouse-pointer': return <SquareMousePointer className={className} />;
    case 'toggle-right': return <ToggleRight className={className} />;
    case 'boxes': return <Boxes className={className} />;
    case 'package': return <Package className={className} />;
    case 'webhook': return <Webhook className={className} />;
    case 'sparkles': return <Sparkles className={className} />;
    case 'bot': return <Bot className={className} />;
    case 'wrench': return <Wrench className={className} />;
    case 'corner-up-left': return <CornerUpLeft className={className} />;
    case 'plug': return <Plug className={className} />;
    case 'tags': return <Tags className={className} />;
    case 'scan-text': return <ScanText className={className} />;
    case 'search': return <Search className={className} />;
    case 'binary': return <Binary className={className} />;
    case 'chevron-down': return <ChevronDown className={className} />;
    case 'hash': return <Hash className={className} />;
    case 'sliders': return <Sliders className={className} />;
    case 'calendar': return <Calendar className={className} />;
    case 'palette': return <Palette className={className} />;
    case 'layout-grid': return <LayoutGrid className={className} />;
    case 'bell': return <Bell className={className} />;
    default: return <Box className={className} />;
  }
}
