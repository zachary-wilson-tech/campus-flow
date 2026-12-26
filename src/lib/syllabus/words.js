// The words that decide whether a line of a syllabus is about graded work.

// Words that mean a line is about graded work.
export const WORK =
  /\b(exams?|midterms?|finals?|quiz(zes)?|tests?|due|projects?|home ?works?|hws?|assignments?|papers?|essays?|labs?|presentations?|reports?|problem sets?|psets?|drafts?|proposals?|portfolios?|discussion (?:posts?|boards?|forums?)|case stud(y|ies)|check-?offs?|(?:book|article|peer|film|literature) reviews?|reviews? (?:by|due)|speech(es)?|performances?|recitals?|practicals?|practicum|research credits?|submit|closes|deadline|(?:hw|quiz|exam|test|lab)\d[\w.]*)\b/i;
// Words that mean it probably isn't, even if a work word is there too.
export const NOT_WORK =
  /\b(no (?:\w+ )?class(?:es)?|no (?:labs?|quiz(?:zes)?|homework|hw|exams?|assignments?|readings?)|optional|unit test\w*|(?:exam|test|midterm|quiz)s?(?: #?\d+)? (?:answer\w*|return\w*|results)|review (?:sessions?|day|class)|(?:review|study) for|(?:exam )?study day|nothing due|(?:exam|test|midterm|final|quiz)s?(?: #?\d+)? review|syllabus review|project help|(?:intro\w*|overview|begins?|starts?) (?:to|of) (?:the )?course|discussions? begins?|grades?\b.{0,30}\bposted|exams? begin\w*|tutoring|schedule changes?|graduation|cancel\w*|exam prep|break|holidays?|labor day|mlk|martin luther|thanksgiving|classes (begin|start|end)|first day|last day|withdraw|drop|office hours|q ?& ?a|(?:exam|test)s? \d+ in[- ]class review|exam (?:schedule )?link|updated|revised|phone)\b/i;
// The start of a cell that says what class is about, not what's due.
export const LABEL =
  /^\W*(?:(?:topics?|(?:assigned |required )?readings?|lecture|in[- ]class|discuss)\b\s*:?|ch\.? ?\d+\s*\/)/i;
// Class meeting days in parentheses, such as "(TTH 11:00 am)". Those aren't when it's due.
export const MEETS = /\(\s*(?:mwf|mw|wf|tth|tr|m|t|w|th|r|f)\b[^)]*\)/gi;
