import { useState } from "react";
import { AreaChart, Button, Card, Heading, Inline, Metric, Table } from "../ui";

const traffic = [
  230, 360, 290, 475, 415, 590, 540, 640, 550, 720, 680, 835,
].map((value, i) => ({ label: `Jun ${i + 1}`, value }));
export default function Traffic() {
  const [show, setShow] = useState(false);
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
            {traffic.map(({ label, value }) => (
              <tr key={label}>
                <td>{label}</td>
                <td data-numeric>{value}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : (
        <AreaChart label="Daily visits in June" data={traffic} />
      )}
    </Card>
  );
}
