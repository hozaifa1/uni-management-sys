import {
  Children, Fragment, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import { filterOptions } from '../../utils/filterOptions';

const LIST_MAX_HEIGHT = 256;
const LIST_MIN_WIDTH = 224;
const GAP = 4;

const textOf = (node) =>
  Children.toArray(node)
    .map((child) => (isValidElement(child) ? textOf(child.props.children) : String(child)))
    .join('');

const readOptions = (children) =>
  Children.toArray(children).flatMap((child) => {
    if (!isValidElement(child)) return [];
    if (child.type === Fragment) return readOptions(child.props.children);
    const label = textOf(child.props.children).replace(/\s+/g, ' ').trim();
    return [{ value: String(child.props.value ?? label), label }];
  });

/**
 * Drop-in replacement for <select> that can be filtered by typing.
 *
 * Takes the same <option> children, and calls `onChange` with
 * `{ target: { name, value } }`. `className` styles the box;
 * `wrapperClassName` sizes it within its parent.
 */
const Select = ({
  id,
  name,
  value,
  onChange,
  children,
  className = '',
  wrapperClassName = 'w-full',
  disabled = false,
  required = false,
  ...props
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const generatedId = useId();
  const inputId = id ?? generatedId;

  const options = readOptions(children);
  const current = String(value ?? '');
  // Like a native select, fall back to the first option.
  const selected = options.find((option) => option.value === current) ?? options[0];
  const hasSelection = !!selected && selected.value !== '';
  const canClear = hasSelection && !required && !disabled && options.some((option) => option.value === '');
  const isOpen = open && !disabled;
  const visibleOptions = isOpen ? filterOptions(options, query) : [];

  // The list is fixed to the viewport so modals and tables cannot clip it.
  const place = useCallback(() => {
    const box = inputRef.current?.getBoundingClientRect();
    if (!box) return;
    const below = window.innerHeight - box.bottom - GAP * 2;
    const above = box.top - GAP * 2;
    const openUp = below < LIST_MAX_HEIGHT && above > below;
    const width = Math.min(Math.max(box.width, LIST_MIN_WIDTH), window.innerWidth - GAP * 2);
    setPosition({
      width,
      left: Math.max(GAP, Math.min(box.left, window.innerWidth - width - GAP)),
      maxHeight: Math.min(LIST_MAX_HEIGHT, openUp ? above : below),
      ...(openUp ? { bottom: window.innerHeight - box.top + GAP } : { top: box.bottom + GAP }),
    });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [isOpen, place]);

  useEffect(() => {
    if (isOpen) listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  const openList = () => {
    if (open || disabled) return;
    setQuery('');
    setActiveIndex(Math.max(options.indexOf(selected), 0));
    setOpen(true);
  };

  const choose = (next) => {
    setOpen(false);
    if (next !== current) onChange?.({ target: { name, value: next } });
  };

  const handleType = (event) => {
    // While closed the box shows the selected label, so keep only the new text.
    setQuery(isOpen ? event.target.value : event.nativeEvent.data ?? '');
    setActiveIndex(0);
    setOpen(true);
  };

  const handleKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        openList();
        return;
      }
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => Math.max(0, Math.min(index + step, visibleOptions.length - 1)));
    } else if (event.key === 'Enter' && isOpen) {
      event.preventDefault();
      if (visibleOptions[activeIndex]) choose(visibleOptions[activeIndex].value);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        {...props}
        ref={inputRef}
        id={inputId}
        name={name}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={`${inputId}-list`}
        aria-autocomplete="list"
        aria-activedescendant={visibleOptions[activeIndex] ? `${inputId}-option-${activeIndex}` : undefined}
        autoComplete="off"
        disabled={disabled}
        required={required}
        // An empty choice stays a placeholder so `required` still blocks it.
        value={isOpen ? query : hasSelection ? selected.label : ''}
        placeholder={isOpen ? 'Type to search...' : selected?.label}
        title={!isOpen && hasSelection ? selected.label : undefined}
        onClick={openList}
        onBlur={() => setOpen(false)}
        onChange={handleType}
        onKeyDown={handleKeyDown}
        className={`${className} w-full pr-9 text-ellipsis disabled:bg-gray-100 disabled:cursor-not-allowed ${
          isOpen ? 'placeholder:text-gray-400' : 'cursor-pointer placeholder:text-gray-700'
        }`}
      />
      {canClear ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Clear selection"
          onClick={() => choose('')}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-gray-400 hover:text-gray-700"
        >
          <X className="w-4 h-4" />
        </button>
      ) : (
        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
      )}

      {isOpen && position && createPortal(
        <ul
          ref={listRef}
          id={`${inputId}-list`}
          role="listbox"
          style={position}
          // Keep focus in the box, so the list is still open when the click lands.
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => event.stopPropagation()}
          className="fixed z-[60] overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg py-1 text-left"
        >
          {visibleOptions.map((option, index) => (
            <li
              key={option.value}
              id={`${inputId}-option-${index}`}
              role="option"
              aria-selected={option === selected}
              onClick={() => {
                choose(option.value);
                inputRef.current?.blur();
              }}
              onMouseMove={() => setActiveIndex(index)}
              className={`px-3 py-2 text-sm cursor-pointer ${
                index === activeIndex ? 'bg-blue-50 text-blue-800' : 'text-gray-700'
              } ${option === selected ? 'font-semibold' : ''}`}
            >
              {option.label}
            </li>
          ))}
          {visibleOptions.length === 0 && (
            <li className="px-3 py-2 text-sm text-gray-500">No matches</li>
          )}
        </ul>,
        document.body
      )}
    </div>
  );
};

export default Select;
