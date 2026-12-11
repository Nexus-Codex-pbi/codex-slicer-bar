# Codex Slicer Bar

## Overview
Data-driven slicer bar with configurable sections. Each section renders as chips or dropdown with single or multi-select, driven by a bridge table. Supports horizontal and vertical fan-out directions.

## Two ways to bind data
- **Simple mode (Fields well).** Drop one or more columns into **Fields**. Each column becomes its own section, its items are that column's distinct values in the model's order (a column's **Sort by column** is respected, because Power BI sends the values in that order), and selecting items filters that column directly. Set each section's display mode (Auto/Chips/Dropdown), selection mode (Single/Multi) and default value in the format pane under **Fields sections**; the section names come from the field names. No configuration table and no `Table.Column` text are needed.
- **Advanced mode (driven by a configuration table).** The eight wells below (Category, Label, Value, Sort order, Display mode, Selection mode, Short label, Default value). Reports built this way behave exactly as before.
- **Rule when both are bound:** if Category or Label is bound, the visual uses Advanced mode and ignores Fields. The **Fields sections** card says so and is disabled. Remove Category and Label to use Fields.

## Features
- Creates slicer sections from a Category field (e.g., Date, Region, Product)
- Each section contains items defined by Label and Value fields (Value is the filter target, e.g., Table.Column)
- Sections can be displayed as chips (horizontal) or dropdown (vertical)
- Supports single or multi-select per section
- Configurable default display and selection modes per section via data roles or formatting pane
- Short label for additional context (e.g., date range when selected)
- Default value to auto-select on load (can be dynamic via measure per page)
- Tooltips showing section, label, value, and short label
- Click to apply filters (single or multi-select)
- Keyboard navigation: arrow keys, Enter, Space to toggle selection
- Context menu (right-click) for cross-filtering and other interactions
- High contrast mode support
- Responsive layout with overflow handling (shows "X more" chip when exceeding max visible)
- Supports keyboard focus and screen readers
- Maximum of 30,000 sections due to data reduction algorithm

## Data Roles
| Role | Display Name | Kind | Required? | Data Type | Description |
|------|--------------|------|-----------|-----------|-------------|
| fields | Fields | Grouping | No (any number) | Any column | Simple mode: each column becomes a section of its own values and filters that column directly. Ignored when Category or Label is bound. |
| relateBy | Relate by (measure) | Measure | No (max 1) | Measure | Simple mode, optional: a measure from the table that links the Fields columns (for example a fact table's count). Each section then lists the values that have data for that measure. Use it to choose which linking table decides the values when there are several. |
| category | Category | Grouping | No (max 1) | Text or Grouping | Section grouping — each distinct value creates a slicer section |
| label | Label | Grouping | No (max 1) | Text or Grouping | Display text for each item within a section |
| value | Value | Grouping | No (max 1) | Text or Grouping | Optional filter-target override as Table.Column (e.g. DimDate.Period). Otherwise the bound label/category column supplies the target. |
| sortOrder | Sort Order | Measure | No (max 1) | Numeric | Numeric sort within each section (ascending) |
| displayMode | Display Mode | Grouping | No (max 1) | Text or Grouping | Render style per section: Chips or Dropdown. Overrides formatting panel default. |
| selectionMode | Selection Mode | Grouping | No (max 1) | Text or Grouping | Selection behaviour per section: Single or Multi. Overrides formatting panel default. |
| shortLabel | Short Label | Grouping | No (max 1) | Text or Grouping | Secondary text shown when item is selected (e.g. date range). Optional. |
| defaultValue | Default Value | Grouping | No (max 1) | Text or Grouping | Label of the item to auto-select on load. Use a measure per page for dynamic defaults. |

Note: Each Advanced-mode role can have at most one field bound; Fields takes any number. A single Category or Label field is sufficient for a simple slicer. Bind both for grouped bridge-table sections. Display is static only when no filter-target metadata can be resolved.

## Formatting Options
The visual provides the following format pane cards:

### General
- Filter: (Internal) Not user-configurable.

### Slicer Bar
- Background Color: Background color of the slicer bar container
- Border Color: Border color of the slicer bar container
- Label Color: Text color for section labels (e.g., "DATE:")
- Label Font Size: Font size for section labels in pixels
- Chip Color: Background color of chips when not selected
- Chip Text Color: Text color of chips when not selected
- Default Display Mode: Auto, Chips, or Dropdown (used when section does not specify displayMode)
- Default Selection Mode: Single or Multi (used when section does not specify selectionMode)
- Max Visible Chips: Maximum number of chips to show before overflowing into a dropdown (when in chips mode)
- Max Visible Sections: Maximum number of sections to display (sections beyond this are not shown)
- Fan Direction: Auto, Fan Right, Fan Left, Fan Up, Fan Down (controls the direction of dropdown panels)

### Fields sections (simple mode)
Shown when the Fields well is bound, with one group per field, named after the field:
- Display mode: Auto (uses the Slicer Bar default), Chips, or Dropdown
- Selection mode: Single or Multi
- Default value: label of the item to select when the report opens (case-insensitive); empty for none

## How to Use
1. Import the `.pbiviz` file into Power BI Desktop (from the Visuals pane -> ... -> Import from file).
2. Locate the visual in the Visualizations pane and add it to the report canvas.
3. Bind data. Simple mode: drop the columns to slice by into **Fields** and stop there. Advanced mode:
   - Category or Label: Bind one field for a simple slicer, or both for grouped sections.
   - Value: Optional target override containing a Table.Column reference.
   - Optional: Sort Order (numeric field to sort items within each section)
   - Optional: Display Mode (text field with values "chips" or "dropdown" to override per section)
   - Optional: Selection Mode (text field with values "single" or "multi" to override per section)
   - Optional: Short Label (text field for additional context, e.g., date range)
   - Optional: Default Value (text field with the label of the item to select by default)
4. Use the format pane to adjust appearance:
   - Set colors, fonts, sizes, and layout options
   - Configure default behaviors for sections that don't override via data roles
   - Set maximum visible chips and sections
   - Choose fan direction for dropdowns
5. Interact:
   - Click a chip to select/deselect (depending on selection mode)
   - Use arrow keys to navigate chips, Enter/Space to toggle
   - Click the section label to open/close dropdown (if in dropdown mode)
   - In dropdown mode, click an item to select/deselect
   - Right-click for the context menu
   - Hover to see tooltips with section, label, value, and short label

## Limitations
- Defaults apply when a section first arrives, its filter target changes, or its configured default changes. Clearing filters does not reapply an unchanged default. An empty or unbound data view resets cached options and selections.
- The visual expects one row per item per section. Duplicate items within a section may cause unexpected behavior.
- Each Advanced-mode data role accepts only one field.
- **Sync slicers is not supported.** Power BI disables sync slicers for a custom slicer bound to more than one field ([Microsoft Learn, enable sync slicers: considerations and limitations](https://learn.microsoft.com/power-bi/developer/visuals/enable-sync-slicers#considerations-and-limitations)).
- Simple mode reads all Fields columns in one query, which returns their combinations. The visual reads at most 30,000 rows, so columns whose combinations exceed that can show an incomplete list of values.
- With two or more Fields columns from different tables, Power BI returns only the value combinations that have rows in a table related to both; with several such tables, the combinations found in any of them (measured in Desktop, #1186). A value with no rows there, for example a period with no data yet, does not appear in multi-field mode, while a single Fields column lists it. Bind **Relate by (measure)** to restrict the sections to one table's data: Desktop returned only that measure's table's combinations.
- If the Fields columns share no related table at all, Power BI shows its own "Can't determine relationships between the fields" message on the visual. A Relate by measure does not fix that case: with a measure from an unrelated table Power BI returns every combination (a cross join).
- Selecting every item in a section applies no filter for that section, so a section with a single value cannot filter.
- The Value role must be a column that can be used in a filter (typically a table.column reference).
- The Display Mode and Selection Mode roles, if bound, must be text fields with the expected values.
- The Default Value role, if bound, must match the label text exactly (case-insensitive).
- The visual does not support hierarchical sections or nested grouping.
- Dropdowns with more than ten options include search. High contrast uses the host palette, including search results and control states.

## Support
For help or questions, visit https://nexuscodex.nexus/support
