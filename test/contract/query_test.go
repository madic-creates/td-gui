package contract

import (
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"
)

// The list's TDQ mode and the strictness of /v1/issues, both td v0.70.0
// behaviour that td-gui leans on: QueryResults sends `q` and the status chips
// to td and renders the answer, and toQueryString relies on td refusing a
// parameter rather than dropping it.

type listResult struct {
	Status int
	OK     bool `json:"ok"`
	Data   struct {
		Issues []struct {
			ID                   string   `json:"id"`
			Type                 string   `json:"type"`
			Status               string   `json:"status"`
			AvailableTransitions []string `json:"available_transitions"`
		} `json:"issues"`
		Total   int  `json:"total"`
		HasMore bool `json:"has_more"`
	} `json:"data"`
	Error struct {
		Code    string `json:"code"`
		Message string `json:"message"`
		Details struct {
			Fields []struct {
				Field string `json:"field"`
				Rule  string `json:"rule"`
			} `json:"fields"`
		} `json:"details"`
	} `json:"error"`
}

func listIssues(t *testing.T, front string, params url.Values) listResult {
	t.Helper()
	resp, err := http.Get(front + "/v1/issues?" + params.Encode())
	if err != nil {
		t.Fatalf("GET /v1/issues?%s: %v", params.Encode(), err)
	}
	defer resp.Body.Close()
	var body listResult
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		t.Fatalf("decode /v1/issues?%s: %v", params.Encode(), err)
	}
	body.Status = resp.StatusCode
	return body
}

func (r listResult) ids() []string {
	ids := make([]string, 0, len(r.Data.Issues))
	for _, issue := range r.Data.Issues {
		ids = append(ids, issue.ID)
	}
	return ids
}

// newQueryProject seeds one P0 bug and one P3 chore next to newProject's P1
// feature, then closes the feature, so a query has something to tell apart.
func newQueryProject(t *testing.T) (front, closedID string) {
	t.Helper()
	var id string
	front, _ = newProjectWith(t, func(run func(args ...string) string, created string) {
		id = created
		run("create", "A bug that is critical enough to be found", "--type", "bug", "--priority", "P0")
		run("create", "A chore that no query in here asks for", "--type", "chore", "--priority", "P3")
	})
	if code := post(t, front+"/v1/issues/"+id+"/close", `{}`); code != http.StatusOK {
		t.Fatalf("close %s: status = %d", id, code)
	}
	return front, id
}

// TestQueryContract pins that `q` narrows the list the way `td query` does,
// in the list's own issue shape, available_transitions included.
func TestQueryContract(t *testing.T) {
	front, _ := newQueryProject(t)

	got := listIssues(t, front, url.Values{"q": {"type = bug AND priority <= P1"}, "limit": {"1000"}})

	if got.Status != http.StatusOK || !got.OK {
		t.Fatalf("status = %d ok = %v: %s", got.Status, got.OK, got.Error.Message)
	}
	if len(got.Data.Issues) != 1 || got.Data.Issues[0].Type != "bug" {
		t.Fatalf("issues = %v, want exactly the one P0 bug", got.ids())
	}
	if len(got.Data.Issues[0].AvailableTransitions) == 0 {
		t.Error("available_transitions is empty on a ?q= result — the list would offer no actions")
	}
}

// TestQueryIncludesClosedContract pins that the expression decides the set,
// closed matches included, unlike the plain list. QueryResults says so in its
// doc comment and the user docs rely on it.
func TestQueryIncludesClosedContract(t *testing.T) {
	front, closedID := newQueryProject(t)

	got := listIssues(t, front, url.Values{"q": {"priority <= P1"}, "limit": {"1000"}})

	if !strings.Contains(strings.Join(got.ids(), ","), closedID) {
		t.Errorf("ids = %v, want the closed P1 %s among them", got.ids(), closedID)
	}
}

// TestQueryStatusNarrowsContract pins that `status` narrows a query rather
// than replacing it, which is how the status chips work in query mode.
func TestQueryStatusNarrowsContract(t *testing.T) {
	front, closedID := newQueryProject(t)

	got := listIssues(t, front, url.Values{"q": {"priority <= P1"}, "status": {"closed"}, "limit": {"1000"}})

	if ids := got.ids(); len(ids) != 1 || ids[0] != closedID {
		t.Errorf("ids = %v, want only the closed P1 %s", ids, closedID)
	}
}

// TestQueryEmptyContract pins what an empty `q` means. toQueryString sends
// one whenever the list is in query mode, and td reads it as no filter: the
// plain open-only list, not every issue as `td query ""` would.
func TestQueryEmptyContract(t *testing.T) {
	front, closedID := newQueryProject(t)

	got := listIssues(t, front, url.Values{"q": {""}, "limit": {"1000"}})

	if got.Status != http.StatusOK {
		t.Fatalf("status = %d, want 200 (%s)", got.Status, got.Error.Message)
	}
	if strings.Contains(strings.Join(got.ids(), ","), closedID) {
		t.Errorf("ids = %v include closed %s — td now reads an empty q as a TDQ that matches everything", got.ids(), closedID)
	}
}

// TestQueryErrorContract pins td's own wording for a broken query, in the
// standard error envelope ApiError reads.
func TestQueryErrorContract(t *testing.T) {
	front, _ := newProject(t)

	got := listIssues(t, front, url.Values{"q": {"status ="}})

	if got.Status != http.StatusBadRequest || got.OK {
		t.Fatalf("status = %d ok = %v, want 400", got.Status, got.OK)
	}
	if got.Error.Code != "validation_error" {
		t.Errorf("code = %q, want validation_error", got.Error.Code)
	}
	if !strings.Contains(got.Error.Message, "parse error") {
		t.Errorf("message = %q, want td's own parse error", got.Error.Message)
	}
	if f := got.Error.Details.Fields; len(f) == 0 || f[0].Field != "q" {
		t.Errorf("fields = %+v, want the error on q", f)
	}
}

// TestListRejectsBadParametersContract pins td's strict parameter validation.
// A typo or a bad value must fail rather than widen the list silently, which
// is what v0.69 did with `status=bogus`.
func TestListRejectsBadParametersContract(t *testing.T) {
	front, _ := newProject(t)

	for _, params := range []url.Values{
		{"staus": {"open"}},
		{"status": {"bogus"}},
		{"priority": {"P9"}},
		{"limit": {"abc"}},
		{"q": {"is(open)"}, "search": {"x"}},
	} {
		got := listIssues(t, front, params)
		if got.Status != http.StatusBadRequest || got.Error.Code != "validation_error" {
			t.Errorf("?%s: status = %d code = %q, want 400 validation_error", params.Encode(), got.Status, got.Error.Code)
		}
	}
}

// TestListAcceptsWhatTheGUISendsContract pins that every parameter
// toQueryString and useIssueIndex can produce is one td accepts. Under strict
// validation a name td does not know is a 400 rather than an ignored filter,
// so a drift here breaks the list outright.
func TestListAcceptsWhatTheGUISendsContract(t *testing.T) {
	front, _ := newProject(t)

	for _, params := range []url.Values{
		{"limit": {"1000"}},
		{"status": {"closed"}, "limit": {"1000"}},
		{"status": {"open", "in_progress", "blocked", "in_review", "closed"}, "limit": {"1000"}},
		{"type": {"bug", "feature", "task", "epic", "chore"}, "limit": {"1000"}},
		{"priority": {"P0", "P1", "P2", "P3", "P4"}, "limit": {"1000"}},
		{"search": {"contract"}, "limit": {"1000"}},
		{"q": {"type = bug"}, "status": {"open"}, "limit": {"1000"}},
	} {
		if got := listIssues(t, front, params); got.Status != http.StatusOK {
			t.Errorf("?%s: status = %d (%s), want 200", params.Encode(), got.Status, got.Error.Message)
		}
	}
}

// TestHandoffHistoryContract pins the detail request useIssue sends,
// `with=reviews,handoffs`, and the shape HandoffPanel reads: every handoff,
// newest first, with latest_handoff equal to the head.
func TestHandoffHistoryContract(t *testing.T) {
	var id string
	front, _ := newProjectWith(t, func(run func(args ...string) string, created string) {
		id = created
		run("handoff", id, "--done", "first pass")
		run("handoff", id, "--done", "second pass")
	})

	var body struct {
		Data struct {
			LatestHandoff struct {
				ID string `json:"id"`
			} `json:"latest_handoff"`
			Handoffs []struct {
				ID   string   `json:"id"`
				Done []string `json:"done"`
			} `json:"handoffs"`
		} `json:"data"`
	}
	getJSON(t, front+"/v1/issues/"+id+"?with=reviews,handoffs", &body)

	h := body.Data.Handoffs
	if len(h) != 2 {
		t.Fatalf("handoffs = %+v, want both", h)
	}
	if h[0].ID != body.Data.LatestHandoff.ID {
		t.Errorf("handoffs[0] = %s, latest_handoff = %s, want the same", h[0].ID, body.Data.LatestHandoff.ID)
	}
	if len(h[0].Done) != 1 || h[0].Done[0] != "second pass" {
		t.Errorf("handoffs[0].done = %v, want the newer handoff first", h[0].Done)
	}
}
