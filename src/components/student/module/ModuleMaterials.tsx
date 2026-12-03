import { Download, ExternalLink, FileSpreadsheet, FileText, FolderOpen, Link2 } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui/primitives";
import { DataTable, type Columns } from "@/components/ui/data-table";
import { useToast } from "@/components/ui/toast";
import { downloadMaterial } from "@/lib/studentFiles";
import type { StudyMaterial } from "@/types/student";
import { fmtDate } from "@/lib/utils";

const fmtSize = (kb: number) => (kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);

export function ModuleMaterials({ materials, moduleName }: { materials: StudyMaterial[]; moduleName: string }) {
  const toast = useToast();
  const get = (m: StudyMaterial) => {
    try {
      if (m.fileType === "link" && m.url) {
        window.open(m.url, "_blank", "noopener,noreferrer");
        return;
      }
      downloadMaterial(m, moduleName);
      toast.success(`Downloading ${m.name}`);
    } catch {
      toast.error("Download failed. Please try again.");
    }
  };
  const columns: Columns<StudyMaterial> = [
    {
      accessorKey: "name",
      header: "Material",
      cell: ({ row: { original: m } }) => (
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-brand">
            {m.fileType === "link" ? (
              <Link2 className="h-4 w-4" />
            ) : m.fileType === "csv" ? (
              <FileSpreadsheet className="h-4 w-4" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold">{m.name}</p>
            <p className="truncate text-[11px] text-muted">{m.description}</p>
          </div>
        </div>
      ),
    },
    { accessorKey: "fileType", header: "Type", cell: ({ getValue }) => <Badge tone="neutral" className="uppercase">{getValue() as string}</Badge> },
    { accessorKey: "sizeKb", header: "Size", cell: ({ row: { original: m } }) => <span className="num text-xs">{m.fileType === "link" || !m.sizeKb ? "—" : fmtSize(m.sizeKb)}</span> },
    { accessorKey: "uploadedAt", header: "Uploaded", cell: ({ getValue }) => <span className="text-xs text-muted">{fmtDate(getValue() as string)}</span> },
    {
      id: "actions",
      header: "",
      enableSorting: false,
      cell: ({ row: { original: m } }) => (
        <Button size="sm" variant="soft" onClick={() => get(m)} aria-label={`${m.fileType === "link" ? "Open" : "Download"} ${m.name}`}>
          {m.fileType === "link" ? <><ExternalLink className="h-3.5 w-3.5" /> Open</> : <><Download className="h-3.5 w-3.5" /> Download</>}
        </Button>
      ),
    },
  ];
  return (
    <Card>
      {materials.length === 0 ? (
        <EmptyState icon={<FolderOpen className="h-6 w-6" />} title="No study materials yet" text="Notes, past papers and handouts will appear here once your teacher uploads them." />
      ) : (
        <DataTable data={materials} columns={columns} pageSize={8} emptyTitle="No materials" />
      )}
    </Card>
  );
}
