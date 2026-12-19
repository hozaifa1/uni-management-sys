import { useId } from 'react';
import Select from './Select';

/**
 * Labelled filter dropdown. `options` is [{ value, label }]; an empty `value`
 * means nothing is selected and shows `placeholder`.
 */
const SearchableSelect = ({ label, value, onChange, options, placeholder }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-gray-500 mb-1">
        {label}
      </label>
      <Select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="px-3 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </Select>
    </div>
  );
};

export default SearchableSelect;
