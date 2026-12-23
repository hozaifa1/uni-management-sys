import { createPortal } from 'react-dom';
import { FileText } from 'lucide-react';

/**
 * The main PDF button of a report. Reports that load their own data pass
 * `slot`, the element beside the Filters heading, to show it up there.
 */
const ExportReportButton = ({ onClick, slot }) => {
  const button = (
    <button
      onClick={onClick}
      className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 transition-all shadow-md"
    >
      <FileText className="w-4 h-4" />
      Export Report PDF
    </button>
  );
  if (slot === undefined) return button;
  return slot && createPortal(button, slot);
};

export default ExportReportButton;
