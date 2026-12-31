{
  const $ = id => document.getElementById(id);
  const colours = [
    ['#FBFBF8', 'Off-white', 'Bare paper', 'The page. Most of everything is this.'],
    ['#1A2421', 'Ink', 'C0 M0 Y0 K100', 'Headings and text.'],
    ['#0E4D45', 'Teal', 'C90 M40 Y65 K45', 'The name, what is chosen, anything about our checks.'],
    ['#F26B2B', 'Tangerine', 'C0 M70 Y90 K0', 'The main button, or the one thing to notice.'],
    ['#525E5A', 'Grey-green', 'C0 M0 Y0 K75', 'Smaller text that supports a heading.'],
    ['#FFCB52', 'Stamp yellow', 'C0 M20 Y78 K0', 'The stamp, only on teal.'],
    ['#D99A2B', 'Brass', 'C12 M42 Y95 K2', 'Inside drawings. Never words or buttons.'],
    ['#A32A20', 'Red', 'C22 M95 Y100 K14', 'Cancelling, errors and calling 112.'],
    ['#064B32', 'Logo green', 'C92 M40 Y85 K45', 'The roof in the logo, nowhere else.'],
    ['#E9611B', 'Logo orange', 'C2 M75 Y100 K0', 'The family in the logo, nowhere else.']
  ];
  const rgb = hex => [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)).join(', ');
  $('main-colours').innerHTML = colours.map(([hex, name, print, job]) => `<button data-hex="${hex}"><i style="background:${hex}"></i><span><b>${name}, <span data-code style="display:inline;color:inherit;font-size:inherit">${hex}</span></b><span>RGB ${rgb(hex)}</span><span>Print: ${print}</span><span>${job}</span></span></button>`).join('');

  const messages = [
    ['Introduction', 'Hello Meera ji, this is GharSahyogi. We’ve found someone for your home, and all four checks are complete. See their profile, then say yes or ask for someone else.', 'नमस्ते मीरा जी, यह GharSahyogi है। आपके घर के लिए हमें एक प्रोफ़ेशनल मिले हैं और उनकी चारों जाँच पूरी हैं। उनकी प्रोफ़ाइल देखें, फिर हाँ कहें या किसी और के लिए कहें।'],
    ['Running late', 'Sunita ji will reach you at 9:30 today, not 9:00. We’re sorry for the wait.', 'सुनीता जी आज 9:00 की जगह 9:30 बजे पहुँचेंगी। इंतज़ार के लिए माफ़ करें।'],
    ['Our mistake', 'No one came this morning. That was our mistake, and we’re sorry. Would you like a visit tomorrow at the same time?', 'आज सुबह कोई नहीं आया। यह हमारी गलती थी, माफ़ करें। क्या कल इसी समय विज़िट रखें?'],
    ['Cancelling', 'Your plan will stop on 14 January. Your visits continue until then. Thank you for having us in your home.', 'आपका प्लान 14 जनवरी को बंद होगा। तब तक विज़िट चलती रहेंगी। हमें अपने घर में जगह देने के लिए धन्यवाद।'],
    ['To a professional', 'Hello Sunita ji. A family in Sector 57 would like to meet you on Monday at 10 am. Would that suit you?', 'नमस्ते सुनीता जी। सेक्टर 57 का एक परिवार सोमवार सुबह 10 बजे आपसे मिलना चाहता है। क्या यह समय आपके लिए ठीक है?']
  ];
  $('kinds').innerHTML = messages.map(([name], at) => `<label><input type="radio" name="kind" id="kind-${at}" value="${at}"${at ? '' : ' checked'}><span>${name}</span></label>`).join('');
  const show = at => { $('chat').innerHTML = [['en', messages[at][1], 'Copy'], ['hi', messages[at][2], 'Copy Hindi']].map(([lang, text, label]) => `<div><p lang="${lang}">${text}</p><button class="text-btn" data-text="${text}">${label}</button></div>`).join(''); };
  $('kinds').addEventListener('change', event => show(event.target.value));
  show(0);

  const copy = async (text, where) => {
    let said = 'Copied';
    try { await navigator.clipboard.writeText(text); } catch { said = 'Couldn’t copy'; }
    const before = where.dataset.before ??= where.textContent;
    where.textContent = said;
    $('said').textContent = said;
    setTimeout(() => { where.textContent = before; }, 1400);
  };
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.copy) copy($(button.dataset.copy).innerText, button);
    else if (button.dataset.hex) copy(button.dataset.hex, button.querySelector('[data-code]') ?? button);
    else if (button.dataset.text) copy(button.dataset.text, button);
  });
}
