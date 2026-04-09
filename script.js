const DATA_PATH = "./data/ghg.csv";

const barSvg = d3.select("#barChart");
const lineSvg = d3.select("#lineChart");
const tooltip = d3.select("#tooltip");

const yearRange = document.getElementById("yearRange");
const yearValue = document.getElementById("yearValue");
const scopeSelect = document.getElementById("scopeSelect");
const topNInput = document.getElementById("topN");
const countrySelect = document.getElementById("countrySelect");
const resetBtn = document.getElementById("resetBtn");

let rawData = [];
let years = [];
let countries = [];
let selectedCountries = new Set();

const barMargin = { top: 20, right: 20, bottom: 70, left: 60 };
const barWidth = 920;
const barHeight = 420;

const lineMargin = { top: 20, right: 20, bottom: 50, left: 70 };
const lineWidth = 920;
const lineHeight = 420;

d3.csv(DATA_PATH)
  .then((rows) => {
    rawData = rows
      .map((d) => ({
        country: d.REF_AREA?.trim(),
        year: +d.TIME_PERIOD,
        value: +d.OBS_VALUE
      }))
      .filter((d) => d.country && Number.isFinite(d.year) && Number.isFinite(d.value));

    years = Array.from(new Set(rawData.map((d) => d.year))).sort((a, b) => a - b);
    countries = Array.from(new Set(rawData.map((d) => d.country))).sort();

    initControls();
    updateAll();
    setTimeout(() => updateInsights(), 0);
  })
  .catch((err) => {
    alert("CSV 读取失败，请检查 data/ghg.csv 路径。");
    console.error(err);
  });

function initControls() {
  yearRange.min = years[0];
  yearRange.max = years[years.length - 1];
  yearRange.step = 1;
  yearRange.value = years[years.length - 1];
  yearValue.textContent = yearRange.value;

  countrySelect.innerHTML = countries.map((c) => `<option value="${c}">${c}</option>`).join("");

  yearRange.addEventListener("input", () => {
    yearValue.textContent = yearRange.value;
    updateAll();
  });

  scopeSelect.addEventListener("change", updateAll);

  topNInput.addEventListener("change", () => {
    if (+topNInput.value < 5) topNInput.value = 5;
    if (+topNInput.value > 80) topNInput.value = 80;
    updateAll();
  });

  countrySelect.addEventListener("change", () => {
    const selected = Array.from(countrySelect.selectedOptions).map((o) => o.value);
    selectedCountries = new Set(selected);
    drawLineChart();
    syncBarHighlight();
    updateInsights();
  });

  resetBtn.addEventListener("click", () => {
    selectedCountries.clear();
    Array.from(countrySelect.options).forEach((o) => (o.selected = false));
    drawLineChart();
    syncBarHighlight();
    updateInsights();
  });
}

function getFilteredYearData() {
  const y = +yearRange.value;
  const scope = scopeSelect.value;
  const topN = +topNInput.value;

  let data = rawData.filter((d) => d.year === y);
  if (scope === "country") {
    data = data.filter((d) => /^[A-Z]{3}$/.test(d.country));
  }

  data.sort((a, b) => b.value - a.value);
  return data.slice(0, topN);
}

function updateAll() {
  drawBarChart();
  drawLineChart();
  updateInsights();
}

function drawBarChart() {
  const data = getFilteredYearData();

  barSvg.selectAll("*").remove();

  const innerW = barWidth - barMargin.left - barMargin.right;
  const innerH = barHeight - barMargin.top - barMargin.bottom;

  const g = barSvg.append("g").attr("transform", `translate(${barMargin.left},${barMargin.top})`);

  const x = d3
    .scaleBand()
    .domain(data.map((d) => d.country))
    .range([0, innerW])
    .padding(0.15);

  const y = d3
    .scaleLinear()
    .domain([0, d3.max(data, (d) => d.value) || 1])
    .nice()
    .range([innerH, 0]);

  g.append("g")
    .attr("transform", `translate(0,${innerH})`)
    .call(d3.axisBottom(x))
    .selectAll("text")
    .attr("transform", "rotate(-40)")
    .style("text-anchor", "end");

  g.append("g").call(d3.axisLeft(y));

  g.selectAll(".bar")
    .data(data)
    .join("rect")
    .attr("class", "bar")
    .attr("x", (d) => x(d.country))
    .attr("y", (d) => y(d.value))
    .attr("width", x.bandwidth())
    .attr("height", (d) => innerH - y(d.value))
    .attr("fill", (d) => (selectedCountries.has(d.country) ? "#10b981" : "#3b82f6"))
    .attr("stroke", (d) => (selectedCountries.has(d.country) ? "#065f46" : "none"))
    .attr("stroke-width", (d) => (selectedCountries.has(d.country) ? 2 : 0))
    .style("cursor", "pointer")
    .on("mousemove", (event, d) => {
      tooltip
        .classed("hidden", false)
        .html(`国家/地区：${d.country}<br/>年份：${d.year}<br/>排放：${d.value.toFixed(2)} kg CO2e/人`)
        .style("left", `${event.clientX + 12}px`)
        .style("top", `${event.clientY + 12}px`);
    })
    .on("mouseleave", () => tooltip.classed("hidden", true))
    .on("click", (_, d) => {
      if (selectedCountries.has(d.country)) selectedCountries.delete(d.country);
      else selectedCountries.add(d.country);
      syncSelectBox();
      drawBarChart();
      drawLineChart();
      updateInsights();
    });
}

function drawLineChart() {
  lineSvg.selectAll("*").remove();

  const selected = Array.from(selectedCountries);
  if (selected.length === 0) {
    lineSvg
      .append("text")
      .attr("x", lineWidth / 2)
      .attr("y", lineHeight / 2)
      .attr("text-anchor", "middle")
      .attr("fill", "#6b7280")
      .text("请在主图点击柱子或在左侧多选国家以查看趋势");
    return;
  }

  const series = selected.map((country) => ({
    country,
    values: rawData.filter((d) => d.country === country).sort((a, b) => a.year - b.year)
  }));

  const allValues = series.flatMap((s) => s.values.map((v) => v.value));
  const innerW = lineWidth - lineMargin.left - lineMargin.right;
  const innerH = lineHeight - lineMargin.top - lineMargin.bottom;

  const g = lineSvg.append("g").attr("transform", `translate(${lineMargin.left},${lineMargin.top})`);

  const x = d3.scaleLinear().domain(d3.extent(years)).range([0, innerW]);

  const y = d3
    .scaleLinear()
    .domain([0, d3.max(allValues) || 1])
    .nice()
    .range([innerH, 0]);

  g.append("g")
    .attr("transform", `translate(0,${innerH})`)
    .call(d3.axisBottom(x).ticks(Math.min(8, years.length)).tickFormat(d3.format("d")));

  g.append("g").call(d3.axisLeft(y));

  const color = d3.scaleOrdinal().domain(selected).range(d3.schemeTableau10.concat(d3.schemeSet3));

  const line = d3
    .line()
    .x((d) => x(d.year))
    .y((d) => y(d.value));

  series.forEach((s) => {
    g.append("path")
      .datum(s.values)
      .attr("fill", "none")
      .attr("stroke", color(s.country))
      .attr("stroke-width", 2.2)
      .attr("d", line);

    g.selectAll(`.dot-${s.country}`)
      .data(s.values)
      .join("circle")
      .attr("cx", (d) => x(d.year))
      .attr("cy", (d) => y(d.value))
      .attr("r", 3)
      .attr("fill", color(s.country))
      .on("mousemove", (event, d) => {
        tooltip
          .classed("hidden", false)
          .html(`国家/地区：${s.country}<br/>年份：${d.year}<br/>排放：${d.value.toFixed(2)} kg CO2e/人`)
          .style("left", `${event.clientX + 12}px`)
          .style("top", `${event.clientY + 12}px`);
      })
      .on("mouseleave", () => tooltip.classed("hidden", true));
  });

  const legend = g.append("g").attr("transform", `translate(${innerW - 140}, 10)`);
  selected.forEach((c, i) => {
    const row = legend.append("g").attr("transform", `translate(0, ${i * 18})`);
    row.append("rect").attr("width", 10).attr("height", 10).attr("fill", color(c));
    row
      .append("text")
      .attr("x", 14)
      .attr("y", 9)
      .style("font-size", "12px")
      .text(c);
  });
}

function syncSelectBox() {
  const selected = selectedCountries;
  Array.from(countrySelect.options).forEach((o) => {
    o.selected = selected.has(o.value);
  });
}

function syncBarHighlight() {
  drawBarChart();
}

function updateInsights() {
  const box = document.getElementById("insights");
  if (!box) return;

  const y = +yearRange.value;
  const scope = scopeSelect.value;

  let curr = rawData.filter((d) => d.year === y);
  if (scope === "country") {
    curr = curr.filter((d) => /^[A-Z]{3}$/.test(d.country));
  }

  if (!curr.length) {
    box.innerHTML = "<li>当前筛选下暂无数据。</li>";
    return;
  }

  const sorted = [...curr].sort((a, b) => b.value - a.value);
  const top1 = sorted[0];
  const avg = d3.mean(curr, (d) => d.value);

  let html = `
    <li>${y}年最高排放为 <strong>${top1.country}</strong>，约 <strong>${top1.value.toFixed(2)}</strong> kg CO2e/人。</li>
    <li>${y}年样本平均值约为 <strong>${avg.toFixed(2)}</strong> kg CO2e/人。</li>
  `;

  const selected = Array.from(selectedCountries);
  if (selected.length > 0) {
    html += `<li>当前对比国家：<strong>${selected.join("、")}</strong>。</li>`;
  } else {
    html += `<li>可点击主图柱子或左侧多选国家，查看趋势对比。</li>`;
  }

  box.innerHTML = html;
}
