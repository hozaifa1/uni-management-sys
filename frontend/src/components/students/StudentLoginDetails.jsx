import { useState } from 'react';
import { CheckCircle, Copy, MailCheck, MailWarning } from 'lucide-react';
import toast from 'react-hot-toast';
import PasswordInput from '../common/PasswordInput';

const NOT_EMAILED = {
  no_address: 'No email was sent, because no email address was entered.',
  not_set_up: 'No email was sent, because the LMS has no email account set up yet.',
};

/** Shown once after a student is added: their login, and whether it was emailed. */
const StudentLoginDetails = ({ name, collegeId, password, email, emailStatus, onDone }) => {
  const [copied, setCopied] = useState(false);
  const sent = emailStatus === 'sent';
  const MailIcon = sent ? MailCheck : MailWarning;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        `College ID: ${collegeId}\nPassword: ${password}\nLMS link: ${window.location.origin}`
      );
      setCopied(true);
    } catch {
      toast.error('Could not copy. Press the eye button and copy it by hand.');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div role="dialog" aria-label="Student login details" className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-center gap-3">
          <CheckCircle className="w-8 h-8 text-green-600 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-gray-900">Student added</h2>
            <p className="text-sm text-gray-600 break-words">{name}</p>
          </div>
        </div>

        <p
          role="status"
          className={`flex gap-2 p-3 text-sm rounded-lg border ${
            sent ? 'text-green-800 bg-green-50 border-green-200' : 'text-amber-900 bg-amber-50 border-amber-200'
          }`}
        >
          <MailIcon className="w-5 h-5 shrink-0" />
          <span className="min-w-0 break-words">
            {sent
              ? `Welcome email with the login details sent to ${email}.`
              : `${NOT_EMAILED[emailStatus] || `The welcome email to ${email} could not be sent.`} Please give these details to the student yourself.`}
          </span>
        </p>

        <div>
          <span className="block text-sm font-medium text-gray-700 mb-1">College ID</span>
          <p className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg font-mono break-all">{collegeId}</p>
        </div>
        <div>
          <label htmlFor="new-student-password" className="block text-sm font-medium text-gray-700 mb-1">Password</label>
          <PasswordInput
            id="new-student-password"
            value={password}
            readOnly
            autoComplete="off"
            className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg font-mono"
          />
          <p className="text-xs text-gray-500 mt-1">The password cannot be seen again after you close this.</p>
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={copy}
            className="flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            <Copy className="w-4 h-4" />
            {copied ? 'Copied' : 'Copy details'}
          </button>
          <button
            type="button"
            onClick={onDone}
            className="px-4 py-2 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default StudentLoginDetails;
