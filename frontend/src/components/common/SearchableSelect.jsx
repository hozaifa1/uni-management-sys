import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

/**
 * Dropdown that can be filtered by typing.
 *
 * `options` is [{ value, label }]. An empty `value` means nothing is selected
 * and shows `placeholder`, which is also the first entry in the list.
 */
const SearchableSelect = ({ label, value, onChange, options, placeholder }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const id = useId();

  const selected = options.find((option) => String(option.value) === String(value));

  const visibleOptions = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [{ value: '', label: placeholder }, ...options];
    return options.filter((option) => {
      const text = option.label.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [options, query, placeholder]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (open) listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const openList = () => {
    if (open) return;
    setQuery('');
    setActiveIndex(0);
    setOpen(true);
  };

  const choose = (option) => {
    onChange(String(option.value));
    setOpen(false);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openList();
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) =>
        Math.min(Math.max(index + step, 0), Math.max(visibleOptions.length - 1, 0))
      );
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (visibleOptions[activeIndex]) choose(visibleOptions[activeIndex]);
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="block text-xs font-medium text-gray-500 mb-1">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          open && visibleOptions[activeIndex] ? `${id}-option-${activeIndex}` : undefined
        }
        autoComplete="off"
        value={open ? query : selected?.label ?? ''}
        placeholder={open ? 'Type to search...' : placeholder}
        onFocus={openList}
        onClick={openList}
        onChange={(event) => {
          setQuery(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className="w-full pl-3 pr-9 py-2 border border-gray-300 rounded-lg bg-white text-ellipsis placeholder:text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:placeholder:text-gray-400"
      />
      {selected ? (
        <button
          type="button"
          aria-label={`Clear ${label}`}
          onClick={() => {
            onChange('');
            setOpen(false);
          }}
          className="absolute right-2 bottom-2.5 p-0.5 text-gray-400 hover:text-gray-700"
        >
          <X className="w-4 h-4" />
        </button>
      ) : (
        <ChevronDown className="absolute right-3 bottom-3 w-4 h-4 text-gray-500 pointer-events-none" />
      )}

      {open && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className="absolute z-30 mt-1 w-full min-w-56 max-h-64 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg py-1"
        >
          {visibleOptions.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-option-${index}`}
              role="option"
              aria-selected={String(option.value) === String(value)}
              onMouseDown={(event) => {
                // Keep focus so the list does not close before the click lands.
                event.preventDefault();
                choose(option);
                inputRef.current?.blur();
              }}
              onMouseEnter={() => setActiveIndex(index)}
              className={`px-3 py-2 text-sm cursor-pointer ${
                index === activeIndex ? 'bg-blue-50 text-blue-800' : 'text-gray-700'
              } ${String(option.value) === String(value) ? 'font-semibold' : ''}`}
            >
              {option.label}
            </li>
          ))}
          {visibleOptions.length === 0 && (
            <li className="px-3 py-2 text-sm text-gray-500">No matches</li>
          )}
        </ul>
      )}
    </div>
  );
};

export default SearchableSelect;
