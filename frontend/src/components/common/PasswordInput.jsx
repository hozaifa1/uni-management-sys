import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/** A password box with an eye button that shows or hides what is typed. */
const PasswordInput = ({ className = '', ...props }) => {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className="relative">
      <input {...props} type={visible ? 'text' : 'password'} className={`${className} pr-11`} />
      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 px-3 flex items-center text-gray-400 hover:text-gray-700 rounded-r-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <Icon className="w-5 h-5" />
      </button>
    </div>
  );
};

export default PasswordInput;
