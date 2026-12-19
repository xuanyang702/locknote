package credentials

import (
	"database/sql"
	"path/filepath"
	"testing"

	"locknote/internal/crypto"
	"locknote/internal/database"

	_ "modernc.org/sqlite"
)

func TestParentLabelPersistsAndMigrationKeepsData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "locknote-test.db")
	db, err := database.New(path)
	if err != nil {
		t.Fatal(err)
	}
	service := NewService(db)
	key := crypto.NewService().DeriveDataKey("CRED-TEST-KEY")
	service.SetMasterKey(key)

	old, err := service.Create(CreateCredentialInput{Type: TypeAPI, Name: "Old Standalone", Role: RoleSub})
	if err != nil {
		t.Fatal(err)
	}
	labeled, err := service.Create(CreateCredentialInput{Type: TypeAPI, Name: "Labeled", Role: RoleSub, ParentLabel: "  某某上游 ", Link: "https://login.example.com"})
	if err != nil {
		t.Fatal(err)
	}
	if labeled.ParentLabel != "某某上游" || labeled.ParentID != "" || labeled.Role != RoleSub || labeled.Link != "https://login.example.com" {
		t.Fatalf("unexpected labeled: %+v", labeled)
	}
	primary, err := service.Create(CreateCredentialInput{Type: TypeAPI, Name: "P", Role: RolePrimary})
	if err != nil {
		t.Fatal(err)
	}
	attached, err := service.Create(CreateCredentialInput{Type: TypeAPI, Name: "A", Role: RoleSub, ParentID: primary.ID, ParentLabel: "ignored"})
	if err != nil {
		t.Fatal(err)
	}
	if attached.ParentID != primary.ID || attached.ParentLabel != "" {
		t.Fatalf("unexpected attached: %+v", attached)
	}
	updated, err := service.Update(UpdateCredentialInput{ID: labeled.ID, Name: "Labeled 2", ParentLabel: "别的上游"})
	if err != nil {
		t.Fatal(err)
	}
	if updated.ParentLabel != "别的上游" || updated.Role != RoleSub {
		t.Fatalf("unexpected update: %+v", updated)
	}
	metas, _ := db.ListCredentials()
	for _, m := range metas {
		if string(m.EncryptedParentLabel) == "别的上游" {
			t.Fatal("label stored in plaintext")
		}
	}
	_ = db.Close()
	dbReopen, err := database.New(path)
	if err != nil {
		t.Fatal(err)
	}
	sr := NewService(dbReopen)
	sr.SetMasterKey(key)
	if got, err := sr.Get(labeled.ID); err != nil || got.ParentLabel != "别的上游" {
		t.Fatalf("label lost after normal reopen: %+v %v", got, err)
	}
	_ = dbReopen.Close()
	// Simulate an older database without the new column, then reopen (migration).
	raw, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := raw.Exec(`ALTER TABLE credentials DROP COLUMN encrypted_parent_label`); err != nil {
		t.Fatal(err)
	}
	_ = raw.Close()
	db2, err := database.New(path)
	if err != nil {
		t.Fatal(err)
	}
	s2 := NewService(db2)
	s2.SetMasterKey(key)
	got, err := s2.Get(old.ID)
	if err != nil || got.Name != "Old Standalone" || got.Role != RoleSub || got.ParentLabel != "" {
		t.Fatalf("old standalone changed: %+v %v", got, err)
	}
	got, err = s2.Get(labeled.ID)
	if err != nil || got.Name != "Labeled 2" || got.Role != RoleSub {
		t.Fatalf("labeled record damaged by migration: %+v %v", got, err)
	}
	_ = db2.Close()
}
