import {
  BarChart3,
  Box,
  Calculator,
  Clapperboard,
  ClipboardList,
  Contact,
  FileText,
  GitBranch,
  LayoutGrid,
  MessageSquare,
  Newspaper,
  NotebookPen,
  Palette,
  PenTool,
  Presentation,
  Table2,
  TrendingUp,
  Users,
} from 'lucide-react';

interface ServiceIconProps {
  name: string;
  className?: string;
}

export function ServiceIcon({ name, className = 'w-4 h-4' }: ServiceIconProps) {
  switch (name) {
    case 'file-text':
      return <FileText className={className} />;
    case 'table-2':
      return <Table2 className={className} />;
    case 'presentation':
      return <Presentation className={className} />;
    case 'clipboard-list':
      return <ClipboardList className={className} />;
    case 'notebook-pen':
      return <NotebookPen className={className} />;
    case 'newspaper':
      return <Newspaper className={className} />;
    case 'box':
      return <Box className={className} />;
    case 'palette':
      return <Palette className={className} />;
    case 'clapperboard':
      return <Clapperboard className={className} />;
    case 'pen-tool':
      return <PenTool className={className} />;
    case 'git-branch':
      return <GitBranch className={className} />;
    case 'calculator':
      return <Calculator className={className} />;
    case 'trending-up':
      return <TrendingUp className={className} />;
    case 'bar-chart-3':
      return <BarChart3 className={className} />;
    case 'message-square':
      return <MessageSquare className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'contact':
      return <Contact className={className} />;
    default:
      return <LayoutGrid className={className} />;
  }
}
