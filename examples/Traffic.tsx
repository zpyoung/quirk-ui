import { useState } from "react";
import {
  AreaChart,
  Button,
  Card,
  Heading,
  Inline,
  Metric,
  Pagination,
  Table,
} from "../ui";

const traffic = [
  230, 360, 290, 475, 415, 590, 540, 640, 550, 720, 680, 835,
].map((value, i) => ({ label: `Jun ${i + 1}`, value }));
const PAGE_SIZE = 5;

export default function Traffic() {
  const [show, setShow] = useState(false);
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(traffic.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = traffic.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );
  return (
    <Card>
      <Inline>
        <Heading>Daily visits</Heading>
        <Button
          variant="quiet"
          aria-expanded={show}
          onClick={() => setShow(!show)}
        >
          {show ? "Show chart" : "View table"}
        </Button>
      </Inline>
      <Inline>
        <Metric label="Today" value="835" change={22.8} />
        <Metric label="Yesterday" value="680" change={-5.6} />
      </Inline>
      {show ? (
        <>
          <Table caption="Visits in June">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" data-numeric>
                  Visits
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map(({ label, value }) => (
                <tr key={label}>
                  <td>{label}</td>
                  <td data-numeric>{value}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination
            label="Daily visits pages"
            page={currentPage}
            pageSize={PAGE_SIZE}
            totalItems={traffic.length}
            onPageChange={({ page: next }) => setPage(next)}
          />
        </>
      ) : (
        <AreaChart label="Daily visits in June" data={traffic} />
      )}
    </Card>
  );
}
