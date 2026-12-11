import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { normalizeLocationSearch } from '../data/egyptLocations'

export interface SearchableSelectOption {
  value: string
  label: string
  searchText: string
  hint?: string
}

interface SearchableSelectProps {
  label: string
  value: string
  options: readonly SearchableSelectOption[]
  placeholder: string
  emptyText: string
  clearLabel: string
  error?: string
  onChange: (value: string) => void
}

export function SearchableSelect({
  label,
  value,
  options,
  placeholder,
  emptyText,
  clearLabel,
  error,
  onChange,
}: SearchableSelectProps) {
  const listId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [filtering, setFiltering] = useState(false)
  const [query, setQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState(0)

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value),
    [options, value],
  )

  const filteredOptions = useMemo(() => {
    if (!filtering) return options
    const normalizedQuery = normalizeLocationSearch(query)
    if (!normalizedQuery) return options
    return options.filter((option) =>
      normalizeLocationSearch(option.searchText).includes(normalizedQuery),
    )
  }, [filtering, options, query])

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
        setFiltering(false)
        setQuery('')
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [])

  function openList() {
    setIsOpen(true)
    setFiltering(false)
    setQuery('')
    setHighlightedIndex(0)
  }

  function selectOption(optionValue: string) {
    onChange(optionValue)
    setIsOpen(false)
    setFiltering(false)
    setQuery('')
  }

  function clearSelection() {
    onChange('')
    setQuery('')
    setFiltering(false)
    setIsOpen(true)
    setHighlightedIndex(0)
    inputRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!isOpen) {
        openList()
        return
      }
      setHighlightedIndex((current) =>
        filteredOptions.length === 0 ? 0 : (current + 1) % filteredOptions.length,
      )
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) {
        openList()
        return
      }
      setHighlightedIndex((current) =>
        filteredOptions.length === 0
          ? 0
          : (current - 1 + filteredOptions.length) % filteredOptions.length,
      )
      return
    }
    if (event.key === 'Enter' && isOpen) {
      const target = filteredOptions[highlightedIndex]
      if (target) {
        event.preventDefault()
        selectOption(target.value)
      }
      return
    }
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      setIsOpen(false)
      setFiltering(false)
      setQuery('')
    }
  }

  const displayValue = isOpen && filtering ? query : (selectedOption?.label ?? '')

  return (
    <div className="field searchable-select" ref={containerRef}>
      <label htmlFor={`${listId}-input`}>{label}</label>
      <div className="searchable-select-control">
        <input
          id={`${listId}-input`}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={displayValue}
          onFocus={(event) => {
            openList()
            event.currentTarget.select()
          }}
          onClick={(event) => {
            if (!isOpen) {
              openList()
              event.currentTarget.select()
            }
          }}
          onChange={(event) => {
            setIsOpen(true)
            setFiltering(true)
            setQuery(event.target.value)
            setHighlightedIndex(0)
          }}
          onKeyDown={handleKeyDown}
        />
        {value && (
          <button
            type="button"
            className="searchable-select-clear"
            aria-label={clearLabel}
            onMouseDown={(event) => event.preventDefault()}
            onClick={clearSelection}
          >
            ×
          </button>
        )}
        <button
          type="button"
          className="searchable-select-toggle"
          aria-label={label}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false)
              setFiltering(false)
              setQuery('')
            } else {
              openList()
              inputRef.current?.focus()
            }
          }}
        >
          ▾
        </button>
      </div>
      {isOpen && (
        <ul id={listId} role="listbox" className="searchable-select-list">
          {filteredOptions.length === 0 ? (
            <li className="searchable-select-empty">{emptyText}</li>
          ) : (
            filteredOptions.map((option, index) => {
              const selected = option.value === value
              const highlighted = index === highlightedIndex
              return (
                <li
                  key={option.value}
                  role="option"
                  aria-selected={selected}
                  className={`searchable-select-option${selected ? ' is-selected' : ''}${highlighted ? ' is-highlighted' : ''}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onClick={() => selectOption(option.value)}
                >
                  <span>{option.label}</span>
                  {option.hint && <span className="searchable-select-hint">{option.hint}</span>}
                </li>
              )
            })
          )}
        </ul>
      )}
      {error && <small className="field-error">{error}</small>}
    </div>
  )
}
