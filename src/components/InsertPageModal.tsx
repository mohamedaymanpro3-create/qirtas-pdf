import React, { useState } from 'react';
import { X, FilePlus2, Square, AlignJustify, Grid3x3 } from 'lucide-react';
import type {
  InsertPosition,
  PageTemplateType,
  PaperColorType,
  PaperSizeType,
} from '../types';

interface InsertPageModalProps {
  currentPage: number;
  totalPages: number;
  mode?: 'insert' | 'new-notebook';
  initialTemplate?: PageTemplateType;
  onClose: () => void;
  onConfirm: (opts: {
    template: PageTemplateType;
    color: PaperColorType;
    size: PaperSizeType;
    position: InsertPosition;
    count: number;
    title?: string;
  }) => void;
}

export const InsertPageModal: React.FC<InsertPageModalProps> = ({
  currentPage,
  totalPages,
  mode = 'insert',
  initialTemplate = 'lined',
  onClose,
  onConfirm,
}) => {
  const [template, setTemplate] = useState<PageTemplateType>(initialTemplate);
  const [color, setColor] = useState<PaperColorType>('white');
  const [size, setSize] = useState<PaperSizeType>(mode === 'new-notebook' ? 'a4' : 'match');
  const [position, setPosition] = useState<InsertPosition>('after');
  const [count, setCount] = useState<number>(mode === 'new-notebook' ? 4 : 1);
  const [title, setTitle] = useState('دفتر ملاحظات جديد');

  const isNotebook = mode === 'new-notebook';

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={isNotebook ? 'إنشاء دفتر جديد' : 'إضافة صفحة'}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <FilePlus2 size={18} />
            {isNotebook ? 'إنشاء دفتر جديد' : 'إضافة صفحة جديدة'}
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {isNotebook && (
            <div>
              <label className="field-label" htmlFor="nb-title">عنوان الدفتر</label>
              <input
                id="nb-title"
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: ملاحظات الرياضيات"
              />
            </div>
          )}

          <div>
            <div className="field-label">نمط الورقة</div>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${template === 'blank' ? 'active' : ''}`}
                onClick={() => setTemplate('blank')}
              >
                <Square size={18} />
                فارغة
              </button>
              <button
                type="button"
                className={`seg-btn ${template === 'lined' ? 'active' : ''}`}
                onClick={() => setTemplate('lined')}
              >
                <AlignJustify size={18} />
                مسطّرة
              </button>
              <button
                type="button"
                className={`seg-btn ${template === 'grid' ? 'active' : ''}`}
                onClick={() => setTemplate('grid')}
              >
                <Grid3x3 size={18} />
                مربعات
              </button>
            </div>
          </div>

          <div>
            <div className="field-label">لون الورقة</div>
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${color === 'white' ? 'active' : ''}`}
                onClick={() => setColor('white')}
              >
                <span
                  style={{
                    width: 24,
                    height: 16,
                    borderRadius: 4,
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                  }}
                />
                أبيض
              </button>
              <button
                type="button"
                className={`seg-btn ${color === 'cream' ? 'active' : ''}`}
                onClick={() => setColor('cream')}
              >
                <span
                  style={{
                    width: 24,
                    height: 16,
                    borderRadius: 4,
                    background: '#fbf7eb',
                    border: '1px solid #d6ccb3',
                  }}
                />
                كريمي
              </button>
              <button
                type="button"
                className={`seg-btn ${color === 'night' ? 'active' : ''}`}
                onClick={() => setColor('night')}
              >
                <span
                  style={{
                    width: 24,
                    height: 16,
                    borderRadius: 4,
                    background: '#1c2129',
                    border: '1px solid #394452',
                  }}
                />
                داكن
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: isNotebook ? '1fr' : '1fr 1fr', gap: 12 }}>
            {!isNotebook && (
              <div>
                <label className="field-label" htmlFor="insert-pos">موضع الإضافة</label>
                <select
                  id="insert-pos"
                  className="input"
                  value={position}
                  onChange={(e) => setPosition(e.target.value as InsertPosition)}
                >
                  <option value="after">بعد الصفحة الحالية ({currentPage})</option>
                  <option value="before">قبل الصفحة الحالية ({currentPage})</option>
                  <option value="end">في نهاية الملف (بعد {totalPages})</option>
                </select>
              </div>
            )}

            <div>
              <label className="field-label" htmlFor="insert-size">حجم الصفحة</label>
              <select
                id="insert-size"
                className="input"
                value={size}
                onChange={(e) => setSize(e.target.value as PaperSizeType)}
              >
                {!isNotebook && <option value="match">مطابق للصفحة الحالية</option>}
                <option value="a4">A4 قياسي</option>
                <option value="letter">Letter</option>
              </select>
            </div>
          </div>

          {isNotebook && (
            <div>
              <label className="field-label" htmlFor="nb-count">عدد الصفحات</label>
              <input
                id="nb-count"
                type="number"
                min={1}
                max={50}
                className="input"
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
              />
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            إلغاء
          </button>
          <button
            className="btn btn-primary"
            onClick={() =>
              onConfirm({
                template,
                color,
                size,
                position,
                count: isNotebook ? count : 1,
                title: isNotebook ? title.trim() || 'دفتر ملاحظات جديد' : undefined,
              })
            }
          >
            <FilePlus2 size={16} />
            {isNotebook ? 'إنشاء وفتح الدفتر' : 'إضافة الصفحة'}
          </button>
        </div>
      </div>
    </div>
  );
};
