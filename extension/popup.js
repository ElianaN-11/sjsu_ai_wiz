const messageInput = document.querySelector('#message');
const analyzeButton = document.querySelector('#analyze');
const result = document.querySelector('#result');

analyzeButton.addEventListener('click', () => {
  const analysis = analyzeScamMessage(messageInput.value);
  result.hidden = false;
  result.innerHTML = `
    <h2>Risk level: ${analysis.riskLevel}</h2>
    <p>${analysis.summary}</p>
    ${analysis.warningSigns.length ? `<strong>Warning signs</strong><ul>${analysis.warningSigns.map((sign) => `<li>${sign}</li>`).join('')}</ul>` : '<p>No common warning signs detected.</p>'}
  `;
});
